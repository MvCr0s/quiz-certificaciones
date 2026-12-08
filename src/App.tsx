import { useRoute } from './router'
import Home from './views/Home'
import ImportView from './views/ImportView'
import BankView from './views/BankView'
import QuizView from './views/QuizView'
import ResultView from './views/ResultView'

export default function App() {
  const route = useRoute()
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-4 pb-16 sm:pt-8">
      {route.name === 'home' && <Home />}
      {route.name === 'import' && <ImportView />}
      {route.name === 'bank' && <BankView key={route.id} id={route.id} />}
      {route.name === 'quiz' && <QuizView key={route.id} id={route.id} />}
      {route.name === 'result' && <ResultView key={route.id} id={route.id} />}
    </div>
  )
}
