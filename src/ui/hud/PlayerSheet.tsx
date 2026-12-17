import { motion } from 'framer-motion';
import type { GameState, Player } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { swatch } from '../theme';

/** Tap a player in the top-left list: their brain cells and every tile they own, with price and rent. */
export function PlayerSheet({ state, player, me, onClose }: { state: GameState; player: Player; me: boolean; onClose: () => void }) {
  const owned = state.tiles.filter((t) => t.ownerId === player.id);
  const groupOf = (id?: string) => state.groups.find((g) => g.id === id);
  const full = (gid?: string) => !!gid && state.tiles.filter((t) => t.groupId === gid).every((t) => t.ownerId === player.id);
  const worth = owned.reduce((n, t) => n + (t.price ?? 0), 0);
  const here = state.tiles[player.position];
  const c = swatch(player.color);

  return (
    <motion.div className="psheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="psheet panel"
        role="dialog"
        aria-label={`${player.name}'s properties`}
        onClick={(e) => e.stopPropagation()}
        initial={{ y: 40, scale: 0.96, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 30, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        style={{ ['--pc' as string]: c.fill }}
      >
        <div className="psheet-head">
          <div className="psheet-glow" />
          <Brain color={player.color} look={player.look} size={64} mood={player.eliminated ? 'dead' : 'happy'} />
          <div className="psheet-who">
            <b>{player.name}{me && <span className="prow-you"> You</span>}</b>
            <span className="psheet-cells">
              {player.eliminated ? 'Braindead' : <><CellGlyph size={15} /> {player.brainCells.toLocaleString('en-IN')} brain cells</>}
            </span>
            <span className="psheet-meta">
              {owned.length} {owned.length === 1 ? 'tile' : 'tiles'} worth {worth.toLocaleString('en-IN')}
              {here && !player.eliminated ? ` · on ${here.name}` : ''}
            </span>
          </div>
          <button className="icon-btn psheet-x" type="button" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <RoundStrip state={state} />

        {owned.length === 0 ? (
          <p className="psheet-empty">No properties yet.</p>
        ) : (
          <ul className="psheet-list">
            <li className="psheet-cols" aria-hidden>
              <span>Property</span>
              <span>Price</span>
              <span>Base rent</span>
              <span>Rent now</span>
            </li>
            {owned.map((t) => {
              const g = groupOf(t.groupId);
              return (
                <li key={t.index} className="psheet-row" style={{ ['--band' as string]: g?.color ?? '#999' }}>
                  <span className="psheet-name">
                    <i className="psheet-band" />
                    <span>
                      {t.name}
                      <small>
                        {g?.name}
                        {full(t.groupId) && <em> · full set x2</em>}
                        {(t.streak ?? 0) > 0 && <em> · {t.streak}/3 defences</em>}
                      </small>
                    </span>
                  </span>
                  <span>{t.price}</span>
                  <span>{t.baseRent ?? t.rent}</span>
                  <b>{t.rent}</b>
                </li>
              );
            })}
          </ul>
        )}
      </motion.div>
    </motion.div>
  );
}

/** Which round the game is in, and the Brain Fever rent multiplier once it kicks in. */
function RoundStrip({ state }: { state: GameState }) {
  const round = state.round ?? 1;
  const from = state.feverFromRound;
  const mult = state.rentMultiplier ?? 1;
  const pct = Math.round((mult - 1) * 100);
  const on = mult > 1.0001;
  return (
    <div className={`psheet-round${on ? ' hot' : ''}`}>
      <span className="psheet-round-n">
        Round <b>{round}</b>
      </span>
      <span className="psheet-round-fever">
        {on
          ? <>Brain Fever: all rents <b>x{mult.toFixed(2)}</b> (+{pct}%)</>
          : from
            ? from - round === 1
              ? <>Brain Fever starts next round: rents +15% every round</>
              : <>Brain Fever from round {from}: rents +15% every round</>
            : null}
      </span>
    </div>
  );
}
