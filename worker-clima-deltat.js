/* Intermediario del clima para la app Delta T de GeoSpray.
   La clave de OpenWeatherMap vive acá, como secreto (OWM_KEY), y nunca llega al teléfono.
   Guarda las respuestas 10 minutos por zona, así una misma zona no consulta de más. */

const PERMITIDOS = [
  'https://geospraypulverizacion-cloud.github.io',
  'http://localhost:8000'                      // para probar desde una computadora
];
const CACHE_SEG = 600;                         // 10 minutos

export default {
  async fetch(pedido, entorno, ctx) {
    const url = new URL(pedido.url);
    const origen = pedido.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': PERMITIDOS.includes(origen) ? origen : PERMITIDOS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Max-Age': '86400'
    };
    if (pedido.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (pedido.method !== 'GET') return json({ error: 'metodo no permitido' }, 405, cors);

    // Solo responde a la app. Un pedido sin origen (otro programa) se rechaza.
    const ref = pedido.headers.get('Referer') || '';
    const deLaApp = PERMITIDOS.some(p => origen === p || ref.startsWith(p));
    if (!deLaApp) return json({ error: 'origen no permitido' }, 403, cors);

    const que = url.pathname.replace(/^\/+|\/+$/g, '');
    if (que !== 'weather' && que !== 'forecast') return json({ error: 'ruta desconocida' }, 404, cors);

    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      return json({ error: 'coordenadas invalidas' }, 400, cors);

    // Redondeo a ~1 km: misma zona, misma respuesta guardada.
    const la = lat.toFixed(2), lo = lon.toFixed(2);
    const clave = new Request(`https://clima.interno/${que}?lat=${la}&lon=${lo}`, pedido);
    const cache = caches.default;
    let r = await cache.match(clave);
    if (r) return conCors(r, cors, 'guardada');

    const destino = `https://api.openweathermap.org/data/2.5/${que}`
      + `?lat=${la}&lon=${lo}&units=metric&lang=es&appid=${encodeURIComponent((entorno.OWM_KEY || '').trim())}`;
    if (!(entorno.OWM_KEY || '').trim()) return json({ error: 'falta la clave en el servidor' }, 500, cors);
    const arriba = await fetch(destino, { cf: { cacheTtl: CACHE_SEG } });
    if (!arriba.ok) return json({ error: 'el servicio del clima no respondio', estado: arriba.status }, 502, cors);

    r = new Response(arriba.body, arriba);
    r.headers.set('Cache-Control', `public, max-age=${CACHE_SEG}`);
    r.headers.delete('Set-Cookie');
    ctx.waitUntil(cache.put(clave, r.clone()));
    return conCors(r, cors, 'nueva');
  }
};

const json = (o, estado, cors) =>
  new Response(JSON.stringify(o), { status: estado, headers: { ...cors, 'Content-Type': 'application/json' } });

function conCors(r, cors, marca) {
  const s = new Response(r.body, r);
  for (const [k, v] of Object.entries(cors)) s.headers.set(k, v);
  s.headers.set('X-Clima-Cache', marca);
  return s;
}
