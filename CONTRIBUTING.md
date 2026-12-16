# Contributing to Game Night

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

## Issues

Use the issue templates: one for bugs and one for ideas. Please include your Game Night and
Home Assistant versions when reporting a bug.

## Pull requests

1. Fork the repository and create a branch.
2. Open your pull request against `main`. It is protected, so changes only land through a pull request.
3. Run the tests: `python3 tests/test_game.py -v`
4. Keep it small and focused, and describe what changed and why.

## Language

- Write issues, pull requests, commits and code comments in English.
- Anything shown to users must be translated: English and Brazilian Portuguese (pt-BR) are
  included, and English is the fallback.

## Releases

Releases are created automatically when the `version` in
`custom_components/game_night/manifest.json` changes on `main`. Only maintainers bump the version.
