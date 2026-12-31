// ---------------------------------------------------------------
// LECTURA DE LA TRAMA DEL EQUIPO DELTA T
// Si cambia el formato que manda el equipo, se toca SOLO este archivo.
// Formatos que entiende hoy:
//  1) Bluetooth clasico, 3 renglones:   24 / 55 / 4.5        (temp, humedad, delta T con decimal)
//  2) BLE con control:                  D,24.3,55,4.5*XX     (XX = XOR de todo lo anterior al *)
//  3) Un solo renglon:                  24.3,55,4.5  o con ;
// ---------------------------------------------------------------
class Trama {
  constructor(alRecibir) { this.alRecibir = alRecibir; this.resto = ''; this.previos = []; }
  reiniciar() { this.resto = ''; this.previos = []; }
  agregar(texto) {
    this.resto += texto;
    const partes = this.resto.split(/[\r\n]+/);
    this.resto = partes.pop().slice(-80);
    for (const p of partes) if (p.trim()) this.renglon(p.trim());
  }
  renglon(l) {
    if (l.startsWith('D,')) {
      const i = l.indexOf('*');
      if (i < 0) return;
      let x = 0;
      for (let k = 0; k < i; k++) x ^= l.charCodeAt(k);
      if (parseInt(l.slice(i + 1, i + 3), 16) !== x) return;      // dato danado
      return this.emitir(l.slice(2, i).split(','));
    }
    const c = l.split(/[,;]/);
    if (c.length === 3) return this.emitir(c);
    if (!/^-?\d+(\.\d+)?$/.test(l)) { this.previos = []; return; }
    if (l.includes('.')) {                                         // el renglon con decimal cierra la medicion
      if (this.previos.length === 2) this.emitir([...this.previos, l]);
      this.previos = [];
    } else this.previos = [...this.previos, l].slice(-2);
  }
  emitir(v) {
    if (v.some(s => !/^\s*-?\d+(\.\d+)?\s*$/.test(s))) return;
    const [t, h, d] = v.map(Number);
    if (t < -40 || t > 80 || h < 0 || h > 100 || d < 0 || d > 50) return;
    // lecturas en cero por falla del sensor: se ignoran y queda la ultima buena
    if (h === 0 || (d === 0 && t > 0 && t <= 50 && h < 95)) return;
    // fuera de 0-50 grados el equipo manda delta T 0.0: no es una medicion valida
    this.alRecibir({ t, h, dt: (d === 0 && (t <= 0 || t > 50)) ? null : d });
  }
}
// Bulbo humedo de Stull, la misma cuenta que hace el equipo
function calcularDeltaT(t, h) {
  const tw = t * Math.atan(0.151977 * Math.sqrt(h + 8.313659)) + Math.atan(t + h) - Math.atan(h - 1.676331)
    + 0.00391838 * Math.pow(h, 1.5) * Math.atan(0.023101 * h) - 4.686035;
  return Math.max(0, t - tw);
}
// Delta T corregido por viento.
// La vida de una gota es t = d2 / (Cte x Delta T) (Matthews, 1988, Cte = 80 sin viento). INTA EEA Oliveros publico
// la Cte para cada velocidad de viento. El Delta T que evaporaria igual SIN viento es: Delta T x Cte(viento) / 80.
const CTE_INTA = [80, 82.41, 84.77, 86.32, 87.87, 92.6, 96.3, 98.03, 108, 113.49, 119.3, 132.27, 145.3, 170.65, 196.2, 221.3];
const VIENTO_A_2M = 0.748;   // el servicio da el viento a 10 m; esto lo lleva a 2 m (FAO 56, ec. 47)
function deltaTCorregido(dt, v10) {
  if (dt == null || v10 == null) return null;
  const v = v10 * VIENTO_A_2M, w = Math.min(15, v), i = Math.min(14, Math.floor(w));
  return { dt: Math.round(dt * (CTE_INTA[i] + (CTE_INTA[i + 1] - CTE_INTA[i]) * (w - i)) / 80 * 10) / 10, mas: v > 15 };
}
if (typeof module !== 'undefined') module.exports = { Trama, calcularDeltaT, deltaTCorregido };
