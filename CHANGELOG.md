# Changelog

Changes that users will notice. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- `/factory`: plan a feature with an agent, then let others write tests, build and review it
- A plan checker looks for gaps in the plan before you approve it. You can skip it
- Other harnesses than T3 Code: Claude Code, Antigravity, dsh, or command line agents without a dispatcher. Choose one with `FACTORY_HARNESS` or in `~/.factory/config.json`
- Glossary of the words this project uses

### Fixed

- `/factory` works in Gemini: the installer now links the skill into the folder that Gemini reads

### Changed

- Moved here from [pi-toolbelt](https://github.com/Nikodem5/pi-toolbelt), where the first version was built
