function visitCounter(pool) {
  return {
    init: () => pool.query(
      'CREATE TABLE IF NOT EXISTS visits (id int PRIMARY KEY, n int NOT NULL)'
    ),

    async hit() {
      const { rows } = await pool.query(
        'INSERT INTO visits (id, n) VALUES (1, 1) ' +
        'ON CONFLICT (id) DO UPDATE SET n = visits.n + 1 RETURNING n'
      );
      return rows[0].n;
    },

    end: () => pool.end()
  };
}

module.exports = { visitCounter };
