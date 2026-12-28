// "Make it smaller": one tiny first move for something you keep putting off,
// and an optional five minutes on it. Same words and feel as the pause's
// "One small step", so the two feel like one idea.
import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Icon } from '../../ui/bits';
import { Sheet, TextArea } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { suggestFirstStep } from './planLogic';
import type { Task } from '../../types';

export function FirstStepSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [step, setStep] = useState('');
  const [smaller, setSmaller] = useState(false);
  const [running, setRunning] = useState<number | null>(null);
  const [left, setLeft] = useState(300);

  useEffect(() => {
    if (!task) return;
    setSmaller(false); setRunning(null); setLeft(300);
    setStep(task.firstStep ?? suggestFirstStep(task, data).step);
    // Only when a different task opens; typing shouldn't reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  useEffect(() => {
    if (running === null) return;
    const id = window.setInterval(() => setLeft(Math.max(0, 300 - Math.round((Date.now() - running) / 1000))), 500);
    return () => window.clearInterval(id);
  }, [running]);

  const save = (text = step) => {
    if (!task || !text.trim()) return;
    update((d) => { const t = d.tasks.find((x) => x.id === task.id); if (t) t.firstStep = text.trim(); });
  };

  const goSmaller = () => {
    if (!task) return;
    hapticTap();
    setSmaller(true);
    setStep(suggestFirstStep(task, data).smaller);
  };

  const close = () => { setRunning(null); onClose(); };

  const finish = () => {
    hapticSuccess();
    save();
    toast(left === 0 ? 'Five minutes done. That counts.' : 'Started. That was the hard part.');
    close();
  };

  return (
    <Sheet open={!!task} onClose={close} title={running !== null ? 'Your 5 minutes' : 'Make it smaller'}>
      {task && running === null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <p className="eyebrow">For</p>
            <p style={{ fontSize: 17, fontWeight: 600, marginTop: 2 }}>{task.title}</p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.45 }}>
              Big things are easier when the first move is tiny. You don't have to finish anything.
            </p>
          </div>
          <div className="lr-step-tile">
            <p className="lr-step-label"><Icon name="Shoe" size={13} /> Your first step</p>
            <TextArea value={step} onChange={(e) => setStep(e.target.value)} maxLength={120} rows={2} aria-label="First step" style={{ resize: 'none' }} />
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>{smaller ? 'Even this much counts.' : 'Change the words if you like.'}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={() => { save(); hapticTap(); setLeft(300); setRunning(Date.now()); }}>
              <Icon name="Clock" size={15} /> Start 5 minutes
            </Button>
            <Button variant="ghost" onClick={() => { save(); hapticSuccess(); toast('First step saved'); close(); }}>Save for later</Button>
            {!smaller && <Button variant="ghost" onClick={goSmaller}>Even smaller</Button>}
          </div>
        </div>
      )}
      {task && running !== null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
          <p className="num" style={{ fontSize: 52, fontWeight: 680, letterSpacing: '-0.02em' }}>
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </p>
          <p style={{ fontSize: 15, fontWeight: 600 }}>{step}</p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {left === 0 ? 'Five minutes done. Keep going if you like, or stop here.' : 'You can stop when the time is up, and it still counts.'}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={finish}>{left === 0 ? 'Done' : "I've started"}</Button>
            <Button variant="ghost" onClick={() => setRunning(null)}>Not now</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
