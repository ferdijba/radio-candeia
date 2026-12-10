const { neon } = require('@neondatabase/serverless');

let tabelasProntas = false;

async function getSql() {
  const sql = neon(process.env.DATABASE_URL);
  if (!tabelasProntas) {
    await sql`CREATE TABLE IF NOT EXISTS ouvintes_ativos (
      sid TEXT PRIMARY KEY,
      visto TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    await sql`CREATE TABLE IF NOT EXISTS ouvintes_dia (
      dia DATE PRIMARY KEY,
      pico INT NOT NULL DEFAULT 0
    )`;
    tabelasProntas = true;
  }
  return sql;
}

function autorizado(req) {
  const senha = process.env.ADMIN_PASSWORD;
  return !!senha && req.headers['x-admin-password'] === senha;
}

module.exports = async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const url = new URL(req.url, 'http://localhost');
    const sql = await getSql();

    // Estatísticas para o admin: pico por dia dos últimos 7 dias
    if (req.method === 'GET' && url.searchParams.get('stats') === '1') {
      if (!autorizado(req)) return res.status(401).json({ error: 'Senha incorreta' });
      const agoraRows = await sql`SELECT count(*)::int AS n FROM ouvintes_ativos WHERE visto > now() - interval '2 minutes'`;
      const dias = await sql`SELECT to_char(dia, 'YYYY-MM-DD') AS dia, pico FROM ouvintes_dia ORDER BY dia DESC LIMIT 7`;
      return res.status(200).json({ agora: agoraRows[0].n, dias });
    }

    // Cada ouvinte com o player tocando envia um sinal (POST) com um código anônimo
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const sid = String(body.sid || '');
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(sid)) return res.status(400).json({ error: 'Identificador inválido' });
      await sql`INSERT INTO ouvintes_ativos (sid, visto) VALUES (${sid}, now())
        ON CONFLICT (sid) DO UPDATE SET visto = now()`;
    } else if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Método não permitido' });
    }

    // Quem não deu sinal nos últimos 2 minutos saiu
    await sql`DELETE FROM ouvintes_ativos WHERE visto < now() - interval '2 minutes'`;
    const rows = await sql`SELECT count(*)::int AS n FROM ouvintes_ativos`;
    const ouvindo = rows[0].n;

    // Guarda o pico do dia (fuso de Brasília)
    await sql`INSERT INTO ouvintes_dia (dia, pico) VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, ${ouvindo})
      ON CONFLICT (dia) DO UPDATE SET pico = GREATEST(ouvintes_dia.pico, EXCLUDED.pico)`;

    return res.status(200).json({ ouvindo });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erro no servidor.' });
  }
};
