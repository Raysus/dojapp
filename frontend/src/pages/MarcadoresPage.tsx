import { useDocumentTitle } from '../hooks/useDocumentTitle'
import PublicShell from '../components/PublicShell'
import '../styles/marcadores.css'

const BOARDS = [
  {
    id: 'kata',
    title: 'Kata',
    file: '/descargas/marcadores/marcador-kata.html',
    download: 'Marcador Kata - Dojirapp.html',
    lead: 'Notas de 3, 5 o 7 jueces. Con 5 o 7 se descartan la más alta y la más baja automáticamente.',
    points: [
      'Escribe cada nota y pasa al siguiente juez solo',
      'Vista previa de lo que ve el público',
      'Historial del torneo guardado en el equipo',
    ],
  },
  {
    id: 'kumite',
    title: 'Kumite',
    file: '/descargas/marcadores/marcador-kumite.html',
    download: 'Marcador Kumite - Dojirapp.html',
    lead: 'Aka y Ao con registro de puntos, sanciones, senshu, cronómetro y campana.',
    points: [
      'Botones grandes y atajos de teclado',
      'Deshacer cualquier error con un clic',
      'Modo por equipos que cuenta victorias',
    ],
  },
] as const

const STEPS = [
  'Descarga el marcador en el computador de la mesa de control, con internet, una sola vez.',
  'El día del torneo ábrelo con doble clic. No necesita internet ni instalar nada.',
  'Pulsa “Abrir pantalla pública” y arrastra esa ventana al proyector o televisor.',
  'Haz clic en la pantalla pública para verla en pantalla completa y controla todo desde la ventana principal.',
]

export default function MarcadoresPage() {
  useDocumentTitle()

  return (
    <PublicShell>
      <div className="boards">
        <section className="publicHero boards-hero">
          <p className="kicker">Herramientas de torneo</p>
          <h1>Marcadores</h1>
          <p>
            Marcadores de kata y kumite para la mesa de control. Se descargan una vez y funcionan
            sin conexión, con una pantalla pública para el proyector.
          </p>
        </section>

        <div className="boards-grid">
          {BOARDS.map(board => (
            <article key={board.id} className={`boards-card boards-card--${board.id}`}>
              <h2>{board.title}</h2>
              <p>{board.lead}</p>
              <ul>
                {board.points.map(point => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <div className="boards-actions">
                <a className="button" href={board.file} download={board.download}>
                  Descargar
                </a>
                <a className="button secondary" href={board.file} target="_blank" rel="noopener">
                  Probar en el navegador
                </a>
              </div>
            </article>
          ))}
        </div>

        <section className="boards-steps">
          <h2>Cómo usarlos el día del torneo</h2>
          <ol>
            {STEPS.map(step => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="boards-note">
            Funciona en Chrome, Edge o Firefox. Si el navegador bloquea la pantalla pública, permite
            las ventanas emergentes para ese archivo. Los datos quedan guardados en el mismo
            computador aunque lo cierres.
          </p>
          <a className="button secondary" href="/descargas/marcadores/instrucciones.html" target="_blank" rel="noopener">
            Abrir instructivo completo
          </a>
        </section>
      </div>
    </PublicShell>
  )
}
