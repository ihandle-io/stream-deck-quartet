# Contributing to Quartet

Open an issue with the OS, Stream Deck software version, hardware model, steps and expected behavior. Use synthetic examples. Remove personal details, file paths, calendar events, track names, profile IDs and credentials from reports. Report security issues through [private reporting](SECURITY.md).

For changes, fork the repository, create a branch and submit a pull request against `main`. Explain what you tested on each platform and include a sample render for UI changes. Maintainers can push verified updates directly to `main`. Keep published tags immutable.

Use Node 24 and Python 3.9 or newer. Run the following from the project root.

```sh
npm ci --ignore-scripts
npm test
python3 tools/build.py
```

Include tests for shared logic and mock platform calls. Keep helper source, build commands, binaries and license notices in sync. Check both packages with the Stream Deck CLI before a release. Do not include generated archives or local configuration. See [build notes](docs/build.md) for native prerequisites and additional tests.
