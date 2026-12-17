import { AnimatePresence, motion } from 'framer-motion';
import { useGame } from './game';
import { HomeScreen } from './screens/HomeScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { GameScreen } from './screens/GameScreen';

export function App() {
  const api = useGame();
  const { state, room } = api;
  const screen = !state || room.status === 'idle' ? 'home' : state.phase === 'lobby' ? 'lobby' : 'game';

  return (
    <>
    <AnimatePresence mode="wait">
      <motion.div
        key={screen}
        style={{ position: 'fixed', inset: 0 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35 }}
      >
        {screen === 'home' && <HomeScreen api={api} />}
        {screen === 'lobby' && <LobbyScreen api={api} />}
        {screen === 'game' && <GameScreen api={api} />}
      </motion.div>
    </AnimatePresence>
    {api.updateAvailable && (
      <div className="update-bar" role="status">
        <span>A newer version is out. Reload to stay in sync, then rejoin with the same code.</span>
        <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>Reload</button>
      </div>
    )}
    </>
  );
}
