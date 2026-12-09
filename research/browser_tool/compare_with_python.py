import sys,json,time,numpy as np
sys.path.insert(0,'/tmp/ref/src')
import essentia; essentia.log.infoActive=False
import essentia.standard as es
from swaralab.sa import estimate_sa
x=np.fromfile('/tmp/audio/nat44.f32',np.float32)
t=time.time(); y=es.EqualLoudness()(x)
f,c=es.PredominantPitchMelodia(frameSize=2048,hopSize=441,minFrequency=60,maxFrequency=1500,guessUnvoiced=False,voicingTolerance=1.4)(y)
print('python melodia',round(time.time()-t,1),'s')
fj=np.array(json.load(open('/tmp/pocjs/f0.json')))
n=min(len(f),len(fj)); f=f[:n]; fj=fj[:n]
both=(f>0)&(fj>0); print('frames',n,'voiced py',(f>0).sum(),'js',(fj>0).sum(),'voicing agree %.2f%%'%(100*((f>0)==(fj>0)).mean()))
d=1200*np.abs(np.log2(f[both]/fj[both])); print('cents diff median %.3f p99 %.3f max %.1f'%(np.median(d),np.percentile(d,99),d.max()))
t=time.time(); print('python tonic', es.TonicIndianArtMusic(minTonicFrequency=100,maxTonicFrequency=375)(x), round(time.time()-t,1),'s')
for name in ['nat48s','nat_rb_js','nat_rb_py','nat_rb2_js']:
    a=np.fromfile(f'/tmp/audio/{name}.f32',np.float32).reshape(-1,2)
    e=estimate_sa(a,48000,method='essentia'); print(name, round(e.hz,3), 'Hz')
p=np.fromfile('/tmp/audio/nat_rb_py.f32',np.float32); j=np.fromfile('/tmp/audio/nat_rb_js.f32',np.float32)
print('JS vs Python R3 output SNR dB %.1f'%(10*np.log10((p**2).sum()/((p-j)**2).sum())))
