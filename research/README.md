# Research

Experiments and evaluations. Run them in Jupyter on WSL2 with `pip install -e ".[dev]"` from the repo root.

- `notebooks/` — one notebook per question (e.g. `01_engine_comparison.ipynb`).
- `clips/` — openly licensed test clips only (tracked with Git LFS).
- `clips_private/` — your own or commercial recordings. **Ignored by git; never committed.**
- `output/` — rendered audio. Ignored by git.

Each notebook ends with a short "Findings" cell. Its conclusion is copied into `docs/PROJECT_LOG.md`.
