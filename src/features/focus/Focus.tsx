// Mind: everything about your head in one place. How you feel today, focus and
// less pull from the phone, what you're learning, and looking back.
// (The tab id stays 'focus' so saved choices keep working.)
import { useStore } from '../../lib/store';
import { ChooseWhatShows, Fold, FoldLabel } from '../../ui/Fold';
import { Stagger, StaggerItem } from '../../ui/motion';
import { featureCheck } from '../../lib/features';
import { useUI } from '../../lib/ui';
import { isAndroidNative } from '../../lib/native';
import { TimeBackCard } from '../timeback/TimeBackCard';
import { hoursAndMinutes, timeBack } from '../timeback/timeBack';
import { ScreenCard } from '../health/HealthExtras';
import { MoodCard } from '../health/Mood';
import { EnergyQuestCard } from '../energy/EnergyQuest';
import { EnergyGoalCard } from '../health/EnergyGoal';
import { SkillsCard } from '../skills/Skills';
import { ReadingCard } from '../life/ReadingCard';
import { PauseSettingsCard } from '../pause/PauseSettings';
import { PauseLookBackCard } from '../pause/PauseLookBack';
import { QuietSettingsCard, quietSummary } from '../quiet/QuietSettings';
import { FocusTimerCard } from './FocusTimer';
import { EveningsCard, eveningsSummary } from './Evenings';
import { LOOK_BACK_FOLD, LookingBack, lookingBackSummary } from './LookingBack';
import type { AppData } from '../../types';

const pauseSummary = (d: AppData): string => {
  const p = d.settings.appPause;
  if (!p?.enabled) return 'Off · a gentle pause before games and apps you pick';
  return `On for ${p.apps.length} app${p.apps.length === 1 ? '' : 's'}`;
};

export function Focus() {
  const { data } = useStore();
  const { navigate } = useUI();
  // Parts you switched off in Settings > What you use stay hidden; their data stays.
  const on = featureCheck(data);
  const tbMin = timeBack(data).minutes;
  const screenSummary = tbMin !== null && tbMin >= 10 ? `${hoursAndMinutes(tbMin)} back this week` : 'One honest number a day';
  const android = isAndroidNative();

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div>
            <p className="eyebrow">A clear head, less phone</p>
            <h1 className="lr-page-title">Mind</h1>
          </div>
        </StaggerItem>

        {/* How you feel, in one tap */}
        {on('focus.checkin') && (
          <StaggerItem>
            <MoodCard />
          </StaggerItem>
        )}

        {/* Less phone: the time you got back, and a block of focus */}
        {(on('focus.screens') || on('focus.timer')) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, alignItems: 'stretch' }}>
            {on('focus.screens') && (
              <StaggerItem>
                <TimeBackCard />
              </StaggerItem>
            )}
            {on('focus.timer') && <FocusTimerCard />}
          </div>
        )}

        {/* What you're learning: skills in tiny steps, and the book you're on */}
        {on('focus.skills') && <StaggerItem><SkillsCard /></StaggerItem>}
        {on('focus.reading') && <StaggerItem><ReadingCard /></StaggerItem>}

        <FoldLabel>More</FoldLabel>
        {(on('focus.lookingBack') || on('focus.wins')) && (
          <Fold id={LOOK_BACK_FOLD} icon="Sparkles" tone="var(--sand)" title="Looking back" summary={lookingBackSummary(data)}>
            <LookingBack />
          </Fold>
        )}
        {on('focus.energy') && (
          <Fold id="mind-energy" icon="Bolt" tone="#8b6cf0" title="Energy quest" summary={`Goal level ${data.settings.energyGoal} of 5`}>
            <div className="lr-fold-stack">
              <EnergyQuestCard />
              <EnergyGoalCard />
            </div>
          </Fold>
        )}
        {on('focus.screens') && (
          <Fold id="focus-screens" icon="DeviceDesktop" tone="var(--bad)" title="Screen time" summary={screenSummary}>
            <ScreenCard />
          </Fold>
        )}
        {android && (
          <Fold id="focus-pause" icon="Shield" tone="var(--accent)" title="Pause before apps" summary={pauseSummary(data)}>
            <div className="lr-fold-stack">
              <PauseSettingsCard onTry={() => window.dispatchEvent(new Event('lr:try-pause'))} />
              <PauseLookBackCard />
            </div>
          </Fold>
        )}
        <Fold id="focus-quiet" icon="Clock" tone="#5e5ce6" title="Phone-free mornings and bedtimes" summary={quietSummary(data)}>
          <QuietSettingsCard />
        </Fold>
        <Fold id="focus-evenings" icon="MoonStars" tone="var(--sand)" title="Evenings" summary={eveningsSummary(data)}>
          <EveningsCard />
        </Fold>
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>
    </div>
  );
}
