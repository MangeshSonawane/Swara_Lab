// Swara Lab clean-up engine: hum, clicks and hiss.
// The same code runs live (inside an AudioWorklet, while you move the sliders) and for
// "Save" (over the whole file), so the saved file is what you heard.
// It has no imports, so it can be loaded as a plain script, in a worklet, or in Node.

const SLClean = (() => {
  // ------------------------------------------------------------------ FFT
  const tables = new Map();
  function fftTable(n) {
    if (tables.has(n)) return tables.get(n);
    const lev = Math.round(Math.log2(n)), rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let r = 0, x = i; for (let j = 0; j < lev; j++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    const t = { n, rev, cos, sin };
    tables.set(n, t);
    return t;
  }
  // in-place complex FFT (inv = true: inverse, unscaled)
  function fft(re, im, inv) {
    const n = re.length, t = fftTable(n), rev = t.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let a = re[i]; re[i] = re[j]; re[j] = a; a = im[i]; im[i] = im[j]; im[j] = a; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const c = t.cos[k], s = inv ? t.sin[k] : -t.sin[k];
          const a = i + j, b = a + half;
          const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  const hann = n => { const w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); return w; };

  // ------------------------------------------------------------------ constants
  const CLICK_T = [0, 20, 13, 9, 6.5, 4.5];   // level -> detection threshold (lower = more sensitive)
  const GAIN_FLOOR = 0.1;   // hiss: never more than -20 dB
  const OVERSUB = 1.5;
  const NOTCH_BW = 0.5;     // Hz
  const AUDIBLE = 1e-4;     // a click repair smaller than this is not counted
  const sizes = sr => { const N = sr >= 32000 ? 4096 : 2048; return { N, H: N / 4 }; };

  // ------------------------------------------------------------------ AR (Burg) for click repair
  function burg(x, p) {
    const len = x.length, f = Float64Array.from(x), b = Float64Array.from(x);
    const a = new Float64Array(p + 1); a[0] = 1;
    const prev = new Float64Array(p + 1);
    for (let m = 1; m <= p; m++) {
      let num = 0, den = 0;
      for (let n = m; n < len; n++) { num += f[n] * b[n - 1]; den += f[n] * f[n] + b[n - 1] * b[n - 1]; }
      const k = den > 0 ? -2 * num / den : 0;
      prev.set(a);
      for (let i = 1; i <= m; i++) a[i] = prev[i] + k * prev[m - i];
      for (let n = len - 1; n >= m; n--) { const fn = f[n]; f[n] = fn + k * b[n - 1]; b[n] = b[n - 1] + k * fn; }
    }
    return a;
  }
  // fill buf[g0..g1) from the AR models of the audio before and after (cross-faded)
  function repair(buf, g0, g1, ctx, p) {
    const L = g1 - g0;
    const before = buf.subarray(g0 - ctx, g0), after = buf.subarray(g1, g1 + ctx);
    const af = burg(before, p);
    const ab = burg(Float64Array.from(after).reverse(), p);
    const fw = new Float64Array(p + L), bw = new Float64Array(p + L);
    for (let i = 0; i < p; i++) { fw[i] = buf[g0 - p + i]; bw[i] = buf[g1 + p - 1 - i]; }
    for (let i = p; i < p + L; i++) {
      let s1 = 0, s2 = 0;
      for (let k = 1; k <= p; k++) { s1 -= af[k] * fw[i - k]; s2 -= ab[k] * bw[i - k]; }
      fw[i] = s1; bw[i] = s2;
    }
    let maxd = 0;
    for (let i = 0; i < L; i++) {
      const w = (i + 1) / (L + 1);
      const v = (1 - w) * fw[p + i] + w * bw[p + L - 1 - i];
      maxd = Math.max(maxd, Math.abs(v - buf[g0 + i]));
      buf[g0 + i] = v;
    }
    return maxd;
  }

  // ------------------------------------------------------------------ engine
  class Engine {
    // an: { hum: {harmonics:[...], track:[f0 per segment], segSec}, noise: Float32Array(N/2+1) }
    constructor(sr, nch, an) {
      this.sr = sr; this.nch = nch; this.an = an;
      const { N, H } = sizes(sr);
      this.N = N; this.H = H;
      this.latency = H + N;               // samples: output lags input by this much
      this.win = hann(N);
      this.p = { hum: 0, clicks: 0, hiss: 0, floor: 0, mode: 'clean', boost: 1 };
      this.maxGap = Math.round(0.0025 * sr);
      this.reset(0);
    }
    set(p) { Object.assign(this.p, p); }
    reset(startSample) {
      const { N, H, nch } = this;
      this.pos = startSample;             // input sample index of the next block (for the hum track)
      this.inFifo = Array.from({ length: nch }, () => new Float64Array(H)); this.inN = 0;
      this.out = Array.from({ length: nch }, () => new Float64Array(H)); this.outRead = 0;   // H zeros pre-filled
      this.biq = Array.from({ length: nch }, () => (this.an.hum.harmonics || []).map(() => [0, 0]));
      this.cb = Array.from({ length: nch }, () => new Float64Array(3 * H));
      this.raw = Array.from({ length: 5 }, () => Array.from({ length: nch }, () => new Float64Array(H)));
      this.fr = Array.from({ length: nch }, () => new Float64Array(N));
      this.ola = Array.from({ length: nch }, () => new Float64Array(N));
      this.psm = new Float64Array(N / 2 + 1); this.gprev = new Float64Array(N / 2 + 1).fill(1);
      this.re = new Float64Array(N); this.im = new Float64Array(N);
      this.repairs = 0; this.blocks = 0;
    }
    humF0(sample) {
      const h = this.an.hum, tr = h.track;
      if (!tr || !tr.length) return h.f0;
      const x = sample / this.sr / h.segSec - 0.5;
      const i = Math.max(0, Math.min(tr.length - 1, Math.floor(x))), j = Math.min(tr.length - 1, i + 1);
      const w = Math.max(0, Math.min(1, x - i));
      return tr[i] * (1 - w) + tr[j] * w;
    }
    // process `len` samples: ins/outs are arrays of Float32Array (one per channel)
    process(ins, outs, len) {
      const { H, nch } = this;
      let done = 0;
      while (done < len) {
        const n = Math.min(len - done, H - this.inN, H - this.outRead);
        for (let c = 0; c < nch; c++) {
          const src = ins[Math.min(c, ins.length - 1)];
          this.inFifo[c].set(src ? src.subarray(done, done + n) : new Float32Array(n), this.inN);
          const o = outs[c]; if (o) for (let i = 0; i < n; i++) o[done + i] = this.out[c][this.outRead + i];
        }
        this.inN += n; this.outRead += n; done += n;
        if (this.inN === H) { this.block(); this.inN = 0; this.outRead = 0; }
      }
    }
    block() {
      const { H, N, nch, p } = this;
      const f0 = this.an.hum.harmonics && this.an.hum.harmonics.length ? this.humF0(this.pos) : 0;
      // raw input history (for "Original" and "Removed", delayed to match)
      const r = this.raw.shift(); for (let c = 0; c < nch; c++) r[c].set(this.inFifo[c]); this.raw.push(r);
      for (let c = 0; c < nch; c++) {
        const x = this.inFifo[c];
        // 1. hum: notches at the mains harmonics, mixed by strength
        const cb = this.cb[c];
        cb.copyWithin(0, H);
        const dst = cb.subarray(2 * H);
        dst.set(x);
        if (f0 && p.hum > 0) {
          const hs = this.an.hum.harmonics;
          for (let k = 0; k < hs.length; k++) {
            const fk = hs[k] * f0;
            if (fk >= this.sr / 2 - 10) continue;
            const w0 = 2 * Math.PI * fk / this.sr, Q = fk / NOTCH_BW, al = Math.sin(w0) / (2 * Q), cw = Math.cos(w0);
            const a0 = 1 + al, b0 = 1 / a0, b1 = -2 * cw / a0, b2 = 1 / a0, a1 = -2 * cw / a0, a2 = (1 - al) / a0;
            const st = this.biq[c][k];
            let z1 = st[0], z2 = st[1];
            for (let i = 0; i < H; i++) {
              const v = dst[i], y = b0 * v + z1;
              z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y;
              dst[i] = y;
            }
            st[0] = z1; st[1] = z2;
          }
          if (p.hum < 1) for (let i = 0; i < H; i++) dst[i] = x[i] - p.hum * (x[i] - dst[i]);
        } else if (f0) {
          for (const st of this.biq[c]) { st[0] = 0; st[1] = 0; }
        }
        // 2. clicks: find and repair in cb[H..2H) (cb[0..H) is history, cb[2H..3H) look-ahead)
        if (p.clicks > 0 && this.blocks >= 2) this.declick(cb, CLICK_T[p.clicks], c === 0);   // not across the silent start
      }
      this.pos += H;
      this.blocks++;
      if (p.countOnly) return;
      // 3. hiss: STFT gating (gain from the mid signal, applied to all channels)
      for (let c = 0; c < nch; c++) { const fr = this.fr[c]; fr.copyWithin(0, H); fr.set(this.cb[c].subarray(H, 2 * H), N - H); }
      const y = this.hiss();
      // 4. output
      const rd = this.raw[0];   // raw input 4 blocks back (= click look-ahead + STFT delay)
      for (let c = 0; c < nch; c++) {
        const o = this.out[c], a = rd[c], b = y[c];
        if (p.mode === 'orig') o.set(a);
        else if (p.mode === 'removed') for (let i = 0; i < H; i++) o[i] = (a[i] - b[i]) * p.boost;
        else o.set(b);
      }
    }
    declick(cb, T, count) {
      const H = this.H, n = cb.length, B = 64, nb = n / B;
      // second difference: clicks are sharp, music and hum are smooth
      const d = new Float64Array(n);
      for (let i = 2; i < n; i++) d[i] = cb[i] - 2 * cb[i - 1] + cb[i - 2];
      const br = new Float64Array(nb);
      for (let b = 0; b < nb; b++) { let s = 0; for (let i = b * B; i < (b + 1) * B; i++) s += d[i] * d[i]; br[b] = Math.sqrt(s / B); }
      const lvl = new Float64Array(nb), tmp = [];
      for (let b = 0; b < nb; b++) {
        tmp.length = 0;
        for (let j = Math.max(0, b - 8); j <= Math.min(nb - 1, b + 8); j++) tmp.push(br[j]);
        tmp.sort((u, v) => u - v);
        lvl[b] = Math.max(tmp[tmp.length >> 1], 1e-6);
      }
      const merge = Math.round(this.sr * 0.001), pre = Math.round(this.sr * 0.0002), post = Math.round(this.sr * 0.0004);
      let i = H;
      while (i < 2 * H) {
        if (Math.abs(d[i]) > T * lvl[i / B | 0]) {
          let last = i, j = i + 1;
          while (j < n - 1 && j - last <= merge) { if (Math.abs(d[j]) > T * lvl[j / B | 0]) last = j; j++; }
          const g0 = i - 2 - pre, g1 = last + post;
          if (g1 - g0 <= this.maxGap && g1 + 512 <= n && g0 - 512 >= 0) {
            const md = repair(cb, g0, g1, 512, 24);
            if (count && md > AUDIBLE) this.repairs++;   // counted on the first channel only
            for (let k = Math.max(2, g0); k < Math.min(n, g1 + 2); k++) d[k] = cb[k] - 2 * cb[k - 1] + cb[k - 2];
          }
          i = last + post + 1;
        } else i++;
      }
    }
    hiss() {
      const { N, H, nch, p, win, re, im } = this;
      const half = N / 2;
      for (let i = 0; i < N; i++) { re[i] = this.fr[0][i] * win[i]; im[i] = nch > 1 ? this.fr[1][i] * win[i] : 0; }
      fft(re, im, false);
      const s = p.hiss;
      if (s > 0) {
        const noise = this.an.noise, fl = Math.pow(10, p.floor / 10) * OVERSUB;
        const P = new Float64Array(half + 1);
        for (let k = 0; k <= half; k++) {
          const k2 = (N - k) % N;
          let mr, mi;
          if (nch > 1) {   // mid = (L + R) / 2 from the packed spectrum Z = L + iR
            const lr = (re[k] + re[k2]) / 2, li = (im[k] - im[k2]) / 2;
            const rr = (im[k] + im[k2]) / 2, ri = -(re[k] - re[k2]) / 2;
            mr = (lr + rr) / 2; mi = (li + ri) / 2;
          } else { mr = re[k]; mi = im[k]; }
          P[k] = mr * mr + mi * mi;
        }
        const g = new Float64Array(half + 1);
        for (let k = 0; k <= half; k++) {
          const ps = (P[Math.max(0, k - 1)] + P[k] + P[Math.min(half, k + 1)]) / 3;
          this.psm[k] = 0.6 * this.psm[k] + 0.4 * ps;
          let G = 1 - fl * noise[k] / Math.max(this.psm[k], 1e-30);
          G = Math.min(1, Math.max(GAIN_FLOOR, G));
          const Gs = 0.5 * (G + this.gprev[k]); this.gprev[k] = G;
          g[k] = 1 - s * (1 - Gs);
        }
        for (let k = 0; k < N; k++) { const gk = g[k <= half ? k : N - k]; re[k] *= gk; im[k] *= gk; }
      }
      fft(re, im, true);
      const out = [];
      for (let c = 0; c < nch; c++) {
        const ola = this.ola[c], src = c === 0 ? re : im;
        for (let i = 0; i < N; i++) ola[i] += src[i] / N * win[i] / 1.5;
        const o = ola.slice(0, H);
        ola.copyWithin(0, H); ola.fill(0, N - H);
        out.push(o);
      }
      return out;
    }
  }

  // ------------------------------------------------------------------ analysis (Auto)
  const tick = () => new Promise(r => setTimeout(r, 0));
  function monoAt(chs, a, n) {
    const m = new Float64Array(n);
    for (const ch of chs) for (let i = 0; i < n; i++) m[i] += ch[a + i] || 0;
    if (chs.length > 1) for (let i = 0; i < n; i++) m[i] /= chs.length;
    return m;
  }
  function prominence(db, df, hz, hw) {
    const i = Math.round(hz / df), w = Math.max(1, Math.round(hw / df)), o10 = Math.round(10 / df), o3 = Math.round(3 / df);
    if (i + o10 >= db.length || i - o10 < 0) return [-99, hz];
    let j = i - w; for (let q = i - w; q <= i + w; q++) if (db[q] > db[j]) j = q;
    const sur = [];
    for (let q = i - o10; q < i - o3; q++) sur.push(db[q]);
    for (let q = i + o3; q < i + o10; q++) sur.push(db[q]);
    sur.sort((a, b) => a - b);
    const med = sur[sur.length >> 1];
    const a_ = db[j - 1], b_ = db[j], g_ = db[j + 1], den = a_ - 2 * b_ + g_;
    const delta = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a_ - g_) / den)) : 0;
    return [db[j] - med, (j + delta) * df];
  }
  const pct = (arr, q) => { const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(q / 100 * (s.length - 1) + 0.5))]; };

  // hum: long-term spectra (0.18 Hz resolution) of stretches spread over the file, from a
  // decimated copy (hum harmonics of interest are below 1 kHz), Welch-averaged
  function decimate(chs, sr, D) {
    const n = chs[0].length, taps = 8 * D + 1, h = new Float64Array(taps), fc = 0.45 / D;
    let sum = 0;
    for (let i = 0; i < taps; i++) {
      const t = i - (taps - 1) / 2;
      h[i] = (t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t)) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (taps - 1)));
      sum += h[i];
    }
    for (let i = 0; i < taps; i++) h[i] /= sum;
    const m = Math.floor(n / D), y = new Float32Array(m), nc = chs.length, half = (taps - 1) / 2;
    for (let j = 0; j < m; j++) {
      const c0 = j * D; let s = 0;
      for (let i = 0; i < taps; i++) {
        const k = c0 + i - half;
        if (k < 0 || k >= n) continue;
        let v = 0; for (let c = 0; c < nc; c++) v += chs[c][k];
        s += h[i] * v;
      }
      y[j] = s / nc;
    }
    return y;
  }
  async function detectHum(chs, sr, progress) {
    const n = chs[0].length, dur = n / sr;
    const D = Math.max(1, Math.floor(sr / 3000)), fs = sr / D;
    const NF = 1 << Math.round(Math.log2(fs / 0.18)), df = fs / NF, maxBin = Math.min(NF / 2, Math.ceil(1100 / df));
    const segSec = dur >= 80 ? Math.max(20, dur / 60) : Math.max(10, dur / 4);
    const nseg = Math.max(1, Math.floor(dur / segSec));
    const none = { harmonics: [], prom: [], track: [], segSec, f0: null, mains: null };
    if (n / D < NF) return none;
    const y = decimate(chs, sr, D);
    await tick();
    const w = hann(NF), specs = [], seglen = Math.round(segSec * fs);
    const re = new Float64Array(NF), im = new Float64Array(NF);
    for (let s = 0; s < nseg; s++) {
      const a0 = Math.min(y.length - Math.max(seglen, NF), s * seglen), a1 = a0 + Math.max(seglen, NF);
      const acc = new Float64Array(maxBin);
      let cnt = 0;
      for (let a = Math.max(0, a0); a + NF <= a1; a += NF / 2) {
        for (let i = 0; i < NF; i++) { re[i] = y[a + i] * w[i]; im[i] = 0; }
        fft(re, im, false);
        for (let i = 0; i < maxBin; i++) acc[i] += re[i] * re[i] + im[i] * im[i];
        cnt++;
      }
      specs.push(acc.map(v => 10 * Math.log10(v / cnt + 1e-30)));
      if (progress) progress((s + 1) / nseg);
      if (s % 4 === 3) await tick();
    }
    let best = none;
    for (const mains of [50, 60]) {
      const f0s = specs.map(db => {
        const pk = [1, 2, 3].map(k => prominence(db, df, k * mains, 1.5 * k));
        let kb = 0; for (let k = 1; k < 3; k++) if (pk[k][0] > pk[kb][0]) kb = k;
        return pk[kb][1] / (kb + 1);
      });
      const hs = [], ps = [];
      for (let k = 1; k <= Math.floor(1000 / mains); k++) {
        const prs = specs.map((db, s) => prominence(db, df, k * f0s[s], 0.2 + 0.01 * k)[0]);
        const pr = prs.length >= 3 ? pct(prs, 25) : Math.min(...prs);
        if (pr >= (k <= 4 ? 6 : 10)) { hs.push(k); ps.push(Math.round(pr * 10) / 10); }
      }
      const sum = a => a.reduce((x, y) => x + y, 0);
      if (hs.length >= 2 && hs.includes(1) && (!best.mains || sum(ps) > sum(best.prom))) {
        // per-segment f0 from the strongest harmonic (hum drifts with tape/disc speed)
        const kref = hs[ps.indexOf(Math.max(...ps))];
        const med = pct(f0s, 50);
        let track = specs.map(db => { const [pr, f] = prominence(db, df, kref * med, 0.6 * kref); return pr >= 3 ? f / kref : med; });
        track = track.map((v, i) => pct(track.slice(Math.max(0, i - 1), i + 2), 50));
        best = { harmonics: hs, prom: ps, track, segSec, f0: Math.round(med * 1000) / 1000, mains };
      }
    }
    return best;
  }

  async function noiseProfile(chs, sr, progress) {
    const { N } = sizes(sr), half = N / 2, n = chs[0].length, w = hann(N);
    const chunkF = Math.max(1, Math.round(60 * sr / N));
    const profs = [], energies = [];
    const re = new Float64Array(N), im = new Float64Array(N);
    const nfr = Math.floor(n / N);
    for (let c0 = 0; c0 < nfr; c0 += chunkF) {
      const cn = Math.min(chunkF, nfr - c0);
      if (cn < 4 && profs.length) break;
      const P = new Float32Array(cn * (half + 1)), e = new Float64Array(cn);
      for (let f = 0; f < cn; f++) {
        const m = monoAt(chs, (c0 + f) * N, N);
        for (let i = 0; i < N; i++) { re[i] = m[i] * w[i]; im[i] = 0; }
        fft(re, im, false);
        let s = 0;
        for (let k = 0; k <= half; k++) { const v = re[k] * re[k] + im[k] * im[k]; P[f * (half + 1) + k] = v; s += v; }
        e[f] = s; energies.push(s);
      }
      // ~0.4 s median, so the troughs inside a phrase don't count as gaps
      const em = e.map((_, i) => pct(e.slice(Math.max(0, i - 2), i + 3), 50));
      const live = [...em].filter(v => v > 1e-12);
      if (live.length) {
        const thr = pct(live, 10), prof = new Float64Array(half + 1);
        let cnt = 0;
        for (let f = 0; f < cn; f++) if (em[f] > 1e-12 && em[f] <= thr) { cnt++; for (let k = 0; k <= half; k++) prof[k] += P[f * (half + 1) + k]; }
        for (let k = 0; k <= half; k++) prof[k] /= cnt;
        profs.push(prof);
      }
      if (progress) progress(Math.min(1, (c0 + cn) / nfr));
      await tick();
    }
    let prof = new Float64Array(half + 1).fill(1e-20);
    if (profs.length) for (let k = 0; k <= half; k++) prof[k] = pct(profs.map(p => p[k]), 50);
    // low envelope across frequency (20th percentile within +-100 Hz, then smoothed):
    // tanpura and held notes are narrow peaks and must not count as noise
    const width = Math.max(3, Math.round(200 / (sr / N)) | 1), hw = width >> 1;
    const db = Array.from(prof, v => 10 * Math.log10(v + 1e-30));
    const pf = db.map((_, k) => { const s = []; for (let j = k - hw; j <= k + hw; j++) s.push(db[Math.min(half, Math.max(0, j))]); s.sort((a, b) => a - b); return s[Math.round(0.2 * (s.length - 1))]; });
    const sm = pf.map((_, k) => { let s = 0; for (let j = k - hw; j <= k + hw; j++) s += pf[Math.min(half, Math.max(0, j))]; return s / width; });
    const noise = Float32Array.from(sm, v => Math.pow(10, v / 10));
    const loud = energies.length ? pct(energies, 50) : 0;
    const music = energies.length ? pct(energies.filter(v => v >= loud), 50) : 1;
    return { noise, music };
  }

  async function clickCounts(chs, sr, an, progress) {
    const n = chs[0].length, plen = Math.round(20 * sr);
    const pieces = n <= 6 * plen ? [[0, n]] : Array.from({ length: 6 }, (_, i) => { const a = Math.round(i * (n - plen) / 5); return [a, a + plen]; });
    const counts = [0, 0, 0, 0, 0, 0]; let minutes = 0;
    const Q = 8192;
    for (let lv = 1; lv <= 5; lv++) {
      for (const [a, b] of pieces) {
        const e = new Engine(sr, chs.length, an);
        e.set({ clicks: lv, hum: 0, hiss: 0, countOnly: true });
        e.reset(a);
        for (let s = a; s < b; s += Q) {
          const m = Math.min(Q, b - s);
          e.process(chs.map(ch => ch.subarray(s, s + m)), [], m);
        }
        counts[lv] += e.repairs;
        if (lv === 1) minutes += (b - a) / sr / 60;
        await tick();
      }
      if (progress) progress(lv / 5);
    }
    return counts.map(c => Math.round(c / Math.max(minutes, 1e-9)));
  }

  async function analyse(chs, sr, progress = () => {}) {
    const hum = await detectHum(chs, sr, f => progress('Looking for hum', f));
    const { noise, music } = await noiseProfile(chs, sr, f => progress('Learning the noise', f));
    const an = { hum, noise };
    const counts = await clickCounts(chs, sr, an, f => progress('Counting clicks', f));
    const noiseDb = 10 * Math.log10(noise.reduce((a, b) => a + b, 0) / Math.max(music, 1e-30) + 1e-30);
    const st = { hum: hum.harmonics.length ? 1 : 0, clicks: 0, hiss: 0, floor: 0 };
    st.hiss = Math.round(Math.min(0.8, Math.max(0, (noiseDb + 38) / 22)) * 10) / 10;
    st.floor = noiseDb > -24 ? 4 : 0;
    // real clicks are found at every level; music taken for clicks grows with the level:
    // go up while the count stays close to what level 1 finds
    if (counts[1] >= 10) for (let lv = 1; lv <= 5 && counts[lv] <= 1.5 * counts[1] + 10; lv++) st.clicks = lv;
    const why = {
      hum: hum.harmonics.length ? `Mains hum at ${hum.mains} Hz with ${hum.harmonics.length} overtone${hum.harmonics.length > 1 ? 's' : ''}.` : 'No mains hum.',
      clicks: st.clicks === 0 ? `Few clicks (${counts[1]} a minute).` :
        st.clicks < 5 ? `About ${counts[st.clicks]} clicks a minute. Above level ${st.clicks} the music itself starts to be taken as clicks.` :
          `About ${counts[5]} clicks a minute.`,
      hiss: `Noise is ${Math.round(-noiseDb)} dB below the music (${noiseDb > -24 ? 'loud' : noiseDb > -32 ? 'noticeable' : 'faint'}).`,
    };
    return { an, auto: st, why, noiseDb, counts };
  }

  return { Engine, analyse, fft, sizes, CLICK_T };
})();
if (typeof module !== 'undefined') module.exports = SLClean;
