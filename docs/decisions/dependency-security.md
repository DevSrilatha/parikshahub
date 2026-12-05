# ADR-013 - Drizzle Kit Dependency Security

Drizzle Kit 0.31.11 introduces a transitive esbuild
development-server vulnerability.

Advisory: GHSA-67mh-4wv8-2f99.

Avoid a forced downgrade of Drizzle Kit.

Apply a targeted esbuild dependency override and
verify migration tooling compatibility.

Drizzle Kit is a development dependency.

Verification: pending audit and migration tests.
