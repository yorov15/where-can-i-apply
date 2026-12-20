# 0003. Принять партию DS-17

Партия B принята и влита в `main` 01.12.2026 (13 вузов, miet не собран).

**Итог ревизии (20.12.2026, база `856213ca`).**
- В рабочих деревьях `nerio-new17-a`, `nerio-new17-a2`, `nerio-new17-b` и `nerio-new17-c` нет ни одного невлитого коммита, ни одной программы вне `origin/main` и ни одного изменённого файла в `data/programs/` (0).
- `docs/HANDOFF.md` и `docs/PROPOSED-SOURCES.md` перенесены в `docs/archive/`.
- Ссылки обновлены в `docs/README.md`, `docs/OPENCODE-PLAN.md` и комментариях `tools/sources.toml`.

**Чем проверено.**
- `node --test tests/structure.test.js` — 12/12 pass.
- `node --test tests/*.test.js` — 1421/1421 pass.
- `PYTHONUTF8=1 python -m pytest -q` — 626 passed, 584 subtests passed.
