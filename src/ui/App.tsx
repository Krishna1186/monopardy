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
  );
}
