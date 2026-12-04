import { AnimatePresence, motion } from 'motion/react';

interface SplashScreenProps {
  visible: boolean;
}

export function SplashScreen({ visible }: SplashScreenProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="viebet-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] } }}
          className="fixed inset-0 z-50 bg-[#252A2D] flex flex-col items-center justify-center px-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-4 text-center"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-xl bg-[#9CE800] text-[#1B2023] flex items-center justify-center font-display font-extrabold text-2xl tracking-tight shadow-lg shadow-[#9CE800]/20">
                VB
              </div>
              <span className="font-display text-4xl font-extrabold tracking-tight text-white">
                vie<span className="text-[#9CE800]">Bet</span>
              </span>
            </div>

            <div className="w-52 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '100%' }}
                transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                className="h-full w-1/2 rounded-full bg-[#9CE800]"
              />
            </div>

            <p className="text-xs font-medium text-slate-300">
              Loading 50+ leagues, live odds &amp; provably fair Crash...
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
