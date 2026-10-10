# Temporary dependency security patches

These small, repository-maintained packages are local overrides for transitive
development dependencies. Replace them with upstream releases once those
releases contain the fixes.

- `braces` is based on upstream 3.0.3 and backports the bounded nesting and AST
  depth checks proposed in [micromatch/braces#72](https://github.com/micromatch/braces/pull/72).
  Parsing and recursive AST helpers cap nesting at 100; cyclic AST parent chains
  are rejected. The local version is `3.0.4-dojapp.0`.
- `sprintf-js` is based on upstream 1.0.3. Numeric format precision is capped to
  the JavaScript-supported range before calling numeric formatting methods, so
  out-of-range precision cannot escape as an uncaught `RangeError`. The local
  version is `1.1.4-dojapp.0`.

The `overrides` in `backend/package.json` make clean installs use these copies.
Do not remove the overrides until a published upstream version includes the
corresponding fix and the lockfile has been regenerated.
