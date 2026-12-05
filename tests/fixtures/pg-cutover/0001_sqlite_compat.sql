-- SQLite functions the app's SQL uses that Postgres lacks under the same name (docs/decisions.md "Zero-downtime
-- deploys: the Postgres adapter (4 Dec 2026)"), so a statement stays one text on both:
--   - scalar MAX(a, b, ...) / MIN(a, b, ...): SQLite's two-or-more-argument MAX/MIN is GREATEST/LEAST, except that it
--     is NULL when any argument is (GREATEST skips NULLs): STRICT gives that;
--   - SUM/MAX/MIN of a comparison (SUM(status='done')): SQLite counts a true comparison as 1; Postgres has no SUM of a
--     boolean. These aggregates count it the same way (MAX/MIN of a boolean: 1 or 0).
CREATE FUNCTION max(anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT GREATEST($1, $2)';
CREATE FUNCTION max(anycompatible, anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT GREATEST($1, $2, $3)';
CREATE FUNCTION min(anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT LEAST($1, $2)';
CREATE FUNCTION min(anycompatible, anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT LEAST($1, $2, $3)';
CREATE FUNCTION max(anycompatible, anycompatible, anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT GREATEST($1, $2, $3, $4)';
CREATE FUNCTION min(anycompatible, anycompatible, anycompatible, anycompatible) RETURNS anycompatible LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT LEAST($1, $2, $3, $4)';

CREATE FUNCTION oomba_sum_bool(bigint, boolean) RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS 'SELECT CASE WHEN $2 IS NULL THEN $1 ELSE COALESCE($1, 0) + CASE WHEN $2 THEN 1 ELSE 0 END END';
CREATE AGGREGATE sum(boolean) (SFUNC = oomba_sum_bool, STYPE = bigint, PARALLEL = SAFE);
CREATE FUNCTION oomba_max_bool(bigint, boolean) RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS 'SELECT CASE WHEN $2 IS NULL THEN $1 ELSE GREATEST(COALESCE($1, 0), CASE WHEN $2 THEN 1 ELSE 0 END) END';
CREATE AGGREGATE max(boolean) (SFUNC = oomba_max_bool, STYPE = bigint, PARALLEL = SAFE);
CREATE FUNCTION oomba_min_bool(bigint, boolean) RETURNS bigint LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS 'SELECT CASE WHEN $2 IS NULL THEN $1 ELSE LEAST(COALESCE($1, 1), CASE WHEN $2 THEN 1 ELSE 0 END) END';
CREATE AGGREGATE min(boolean) (SFUNC = oomba_min_bool, STYPE = bigint, PARALLEL = SAFE);
