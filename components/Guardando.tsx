export default function Guardando() {
  return (
    <div className="velo">
      <div className="velo-caja" role="status">
        <div className="rueda">
          <svg aria-hidden="true" width="140" height="140" viewBox="0 0 140 140">
            <circle cx="70" cy="70" r="62" fill="none" stroke="#e6e9f3" strokeWidth="10" />
            <g className="giro" fill="none" strokeWidth="10" strokeLinecap="round">
              <path d="M70 8A62 62 0 0 1 132 70" stroke="#1a38d6" />
              <path d="M70 132A62 62 0 0 1 8 70" stroke="#a33109" />
            </g>
          </svg>
          <img src="/liahona.png" alt="" />
        </div>
        <p className="velo-titulo">Guardando…</p>
        <p className="velo-texto">Espera un momento. No cierres esta página.</p>
      </div>
    </div>
  );
}
