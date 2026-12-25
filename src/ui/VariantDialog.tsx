import { useEffect, useId, useRef } from 'react';
import type { TreeData } from '../data/types';
import { useStore } from '../state/store';
import { bucketOf } from '../state/allocation';
import { variantSkillName, variantGrantedSkill, type VariantEditor } from '../state/variantState';
import { variantHubGatesSupports } from '../data/normalize';
import { modeName, pathCost } from '../interaction/nodeActions';
import { attributePanelTheme } from './theme';

/** Skill picker for a variant-choice hub (Lessons in War, Defensive Styles,
 *  …). Opens with the pending allocation right after the hub is committed by
 *  path, or when an allocated hub is clicked to switch its skill. Choosing
 *  commits the choice — on a hub whose effects gate support passives,
 *  switching prunes the previous skill's allocated supports (Undo restores
 *  them). Shares the attribute dialog's sheet styling. */
export default function VariantDialog({ data, editor }: Readonly<{ data: TreeData; editor: VariantEditor }>) {
  const allocation = useStore((s) => s.allocation);
  const choices = useStore((s) => s.variantChoices);
  const ascendancyId = useStore((s) => s.ascendancyId);
  const mode = useStore((s) => s.allocationMode);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const hubKey = editor.hubKey;
  const hub = data.nodes[hubKey];
  const effects = hub?.variantEffects ?? [];
  const selected = choices[hubKey];
  const pending = editor.pending;
  // Gating hubs unlock (and prune on switch) support passives; non-gating
  // hubs (Defensive Styles) just swap their display — the wording adapts.
  const gatesSupports = variantHubGatesSupports(data, hubKey);
  // Removal goes through the normal removal flow, which requires editing the
  // tree the hub lives in (ascendancy nodes are always Main).
  const removable = bucketOf(allocation, hubKey) === mode;

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const dismiss = () => {
    ref.current?.close();
    useStore.getState().closeVariantEditor();
  };
  const choose = (effectId: number) => {
    const state = useStore.getState();
    if (state.variantEditor !== editor) return;
    state.chooseVariant(hubKey, effectId);
    // The choice either committed (commitAllocation closed the editor with
    // it) or chained to another unchosen hub on the same path — keep the
    // dialog open for the next hub instead of dismissing it.
    if (useStore.getState().variantEditor === null) dismiss();
  };
  const remove = () => {
    dismiss();
    useStore.getState().requestRemoval(hubKey, data);
  };

  return (
    // The dialog renders outside `.attribute-controls`, so it carries the
    // attribute tokens itself; the sheet CSS reads them via var().
    <dialog className="attribute-dialog" ref={ref} aria-labelledby={titleId} aria-describedby={descriptionId}
      style={attributePanelTheme}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onKeyDown={(event) => event.stopPropagation()}>
      <header>
        <h2 id={titleId}>{hub?.name ?? 'Choose a skill'}</h2>
        <button type="button" className="attribute-dialog__close" aria-label="Close skill picker" onClick={dismiss}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M4 4L16 16M16 4L4 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <p id={descriptionId}>{pending
        ? (gatesSupports
          ? 'Choose which skill this allocation unlocks support passives for.'
          : 'Choose which skill this allocation grants.')
        : (gatesSupports
          ? 'Choose which skill this node supports. Switching removes the previous skill’s allocated support passives — Undo restores them.'
          : 'Choose which skill this node grants. Switching replaces the chosen skill — Undo restores it.')}</p>
      {pending && <p>Path cost: {pathCost(allocation, pending, data, ascendancyId)}</p>}
      {!pending && <p className="attribute-dialog__status">
        Selected: {variantSkillName(data, hubKey, selected) ?? 'None'}</p>}
      <div className="attribute-dialog__options" aria-label="Granted skills">
        {effects.map((effect) => {
          // The option's game-file name (its `skillOverrides` row — the same
          // name the node displays once chosen); the granted skill rides along
          // as a secondary label, skipped when it's already the name (Target:
          // Cadigan's Forge names all four options identically).
          const name = variantSkillName(data, hubKey, effect.effect) ?? `Skill ${effect.effect}`;
          const grant = variantGrantedSkill(data, hubKey, effect.effect);
          return (
            <button key={effect.effect} type="button" className="attribute-dialog__option"
              aria-pressed={selected === effect.effect} onClick={() => choose(effect.effect)}>
              <strong>{name}</strong>
              {grant !== null && grant !== name && (
                <span className="attribute-dialog__option-grant">{grant}</span>
              )}
            </button>
          );
        })}
      </div>
      {!pending && (
        <button type="button" className="attribute-dialog__action attribute-dialog__danger"
          disabled={!removable} title={removable ? undefined : `Switch Editing to ${modeName[mode]} to remove this node.`}
          onClick={remove}>
          Remove node
        </button>
      )}
      <button type="button" className="attribute-dialog__action" onClick={dismiss}>{pending ? 'Cancel path' : 'Done'}</button>
    </dialog>
  );
}
