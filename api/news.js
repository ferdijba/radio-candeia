const { neon } = require('@neondatabase/serverless');

// Cache em memória por instância: os feeds são buscados no máximo a cada 10 minutos.
const TEMPO = 10 * 60 * 1000;
let cache = { chave: '', t: 0, itens: [] };

function limpaTexto(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function pega(bloco, tag) {
  const m = bloco.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i'));
  return m ? m[1] : '';
}

function linkDe(bloco) {
  // Atom: <link href="..."/>; RSS: <link>...</link>
  const m = bloco.match(/<link[^>]*\shref="([^"]+)"[^>]*\/?>/i);
  if (m) return m[1];
  return limpaTexto(pega(bloco, 'link'));
}

function dominio(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return 'fonte'; }
}

function lerFeed(xml, url) {
  // Título do canal fica antes do primeiro item
  const cabeca = xml.split(/<item[\s>]|<entry[\s>]/i)[0];
  const fonte = limpaTexto(pega(cabeca, 'title')) || dominio(url);
  const blocos = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocos.slice(0, 20).map(b => {
    const data = limpaTexto(pega(b, 'pubDate') || pega(b, 'published') || pega(b, 'updated') || pega(b, 'dc:date'));
    return {
      titulo: limpaTexto(pega(b, 'title')),
      link: linkDe(b),
      fonte,
      categoria: '',
      // Só o começo do resumo, nunca o texto completo da matéria
      resumo: limpaTexto(pega(b, 'description') || pega(b, 'summary') || pega(b, 'content:encoded') || pega(b, 'content')).slice(0, 240),
      quando: Date.parse(data) || 0,
      manual: false
    };
  }).filter(i => i.titulo && /^https?:\/\//.test(i.link));
}

async function buscaFeed(url) {
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': 'RadioMetamorfoseWeb/1.0 (leitor de feeds)' }
    });
    if (!r.ok) return [];
    return lerFeed(await r.text(), url);
  } catch (e) {
    return [];
  }
}

module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido' });

    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`SELECT data FROM station_config WHERE id = 1`;
    const data = rows.length ? rows[0].data : {};
    const agora = Date.now();

    const feeds = (Array.isArray(data.feeds) ? data.feeds : []).slice(0, 20);
    const manuais = (Array.isArray(data.noticias) ? data.noticias : []).map(n => ({
      titulo: String((n && n.titulo) || ''),
      resumo: String((n && n.resumo) || ''),
      link: String((n && n.link) || ''),
      fonte: String((n && n.fonte) || 'Painel'),
      categoria: String((n && n.categoria) || ''),
      quando: Date.parse(n && n.quando) || agora,
      manual: true
    })).filter(n => n.titulo);

    const chave = feeds.join('\n');
    if (chave !== cache.chave || agora - cache.t > TEMPO) {
      const partes = await Promise.all(feeds.map(buscaFeed));
      cache = { chave, t: agora, itens: partes.flat() };
    }

    // Junta manuais e feeds, tira repetidos pelo link e ordena do mais novo ao mais antigo
    const vistos = new Set();
    const itens = [...manuais, ...cache.itens]
      .sort((a, b) => b.quando - a.quando)
      .filter(i => {
        const chaveItem = i.link || i.titulo;
        if (vistos.has(chaveItem)) return false;
        vistos.add(chaveItem);
        return true;
      })
      .slice(0, 40);

    return res.status(200).json({ itens, atualizado: new Date(cache.t).toISOString() });
  } catch (e) {
    console.error(e);
    return res.status(200).json({ itens: [], erro: true });
  }
};
