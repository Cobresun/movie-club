# The folders CI checks (package.json): `npm run format:check` covers
# format_paths, `npm run lint` runs oxlint on lint_paths. Sourced by the hooks
# so they check what CI checks and touch nothing else.
# shellcheck disable=SC2034
format_paths=(src migrations netlify lib scripts lint)
lint_paths=(src migrations netlify lib scripts)
