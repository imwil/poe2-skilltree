import type { TreeData } from '../data/types';
import { countBudgets, effectiveBudgetCaps, ASCENDANCY_CAP } from '../state/budgets';
import { isAllocated } from '../state/allocation';
import { useStore } from '../state/store';
import BudgetChip from './BudgetChip';

/** Editing context and its independent budgets share one compact area. */
export default function WeaponSetControls({ data }: Readonly<{ data: TreeData }>) {
  const allocation = useStore((s) => s.allocation);
  const ascendancyId = useStore((s) => s.ascendancyId);
  const mode = useStore((s) => s.allocationMode);
  const enabled = useStore((s) => s.weaponSetsEnabled);
  const setMode = useStore((s) => s.setAllocationMode);
  const setEnabled = useStore((s) => s.setWeaponSetsEnabled);
  const counts = countBudgets(allocation, ascendancyId, data);
  const caps = effectiveBudgetCaps(allocation, ascendancyId, data);
  // Weapon Set 3 is a full weapon set that exists only while Manifold Master
  // is allocated; it also holds that set's one free Weapon Mastery.
  const thirdSet = data.weaponMasteryAnchorKey !== null && isAllocated(allocation, data.weaponMasteryAnchorKey);
  const masteryIn = (bucket: 'set1' | 'set2' | 'set3'): string => {
    for (const key of allocation[bucket]) {
      if (data.weaponMasteryKeys.has(key)) return data.nodes[key]?.name ?? key;
    }
    return '—';
  };
  return (
    <section className="toolbar-points" aria-label="Weapon specialization and points">
      <div className="toolbar-weapon-sets">
        <label className="toolbar-checkbox" title="Plan separate passives per weapon set">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          <span>Weapon Sets</span>
        </label>
        {enabled && <fieldset className="toolbar-editing">
          <legend>Editing</legend>
          <div className="toolbar-segments">
            {([['shared', 'Main'], ['set1', 'Set 1'], ['set2', 'Set 2'], ['set3', 'Set 3']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={mode === value} disabled={value === 'set3' && !thirdSet}
                title={value === 'set3' && !thirdSet ? 'Requires Manifold Master' : undefined}
                onClick={() => setMode(value)}>{label}</button>
            ))}
          </div>
        </fieldset>}
      </div>
      {thirdSet && <p className="toolbar-hint">
        Weapon Masteries — Set 1: {masteryIn('set1')} · Set 2: {masteryIn('set2')} · Set 3: {masteryIn('set3')}.
        Choose one free Mastery per set while editing that set; picking another replaces it.
      </p>}
      {!enabled && (counts.set1 > 0 || counts.set2 > 0 || allocation.set3.size > 0) &&
        <p className="toolbar-hint">Set allocations retained. Enable Weapon Sets to edit them.</p>}
      {enabled || counts.set1 > 0 || counts.set2 > 0 || allocation.set3.size > 0 ? <>
        <div className="toolbar-active-totals" aria-label="Active passive totals">
          <BudgetChip kind="passive" label="Set 1 passives" count={counts.activeIn1} cap={caps.passive}
            note={`${caps.passive - counts.activeIn1} remaining`} emphasized={mode === 'set1'} />
          <BudgetChip kind="passive" label="Set 2 passives" count={counts.activeIn2} cap={caps.passive}
            note={`${caps.passive - counts.activeIn2} remaining`} emphasized={mode === 'set2'} />
          {(thirdSet || counts.set3 > 0) && <BudgetChip kind="passive" label="Set 3 passives" count={counts.activeIn3} cap={caps.passive}
            note={`${caps.passive - counts.activeIn3} remaining`} emphasized={mode === 'set3'} />}
        </div>
        <div className="toolbar-point-breakdown" aria-label="Passive breakdown">
          <BudgetChip kind="passive" label="Shared" count={counts.shared} />
          <BudgetChip kind="weaponSet1" label="Set 1 specialization" count={counts.set1} cap={caps.weaponSet} />
          <BudgetChip kind="weaponSet2" label="Set 2 specialization" count={counts.set2} cap={caps.weaponSet} />
          {(thirdSet || counts.set3 > 0) && <BudgetChip kind="weaponSet3" label="Set 3 specialization" count={counts.set3} cap={caps.weaponSet} />}
        </div>
      </> : <BudgetChip kind="passive" label="Passives" count={counts.shared} cap={caps.passive} />}
      {ascendancyId && <div className="toolbar-ascendancy-budget">
        <BudgetChip kind="ascendancy" label="Ascendancy" count={counts.ascendancy} cap={ASCENDANCY_CAP} />
      </div>}
    </section>
  );
}
