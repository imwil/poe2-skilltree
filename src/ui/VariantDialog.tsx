import { useEffect, useId, useRef } from 'react';
import type { TreeData } from '../data/types';
import { useStore } from '../state/store';
import { bucketOf } from '../state/allocation';
import { variantSkillName, type VariantEditor } from '../state/variantState';
import { modeName, pathCost } from '../interaction/nodeActions';
import { attributePanelTheme } from './theme';

/** Skill picker for a variant-choice hub (Lessons in War). Opens with the
 *  pending allocation right after the hub is committed by path, or when an
 *  allocated hub is clicked to switch its skill. Choosing commits the choice —
 *  switching prunes the previous skill's allocated support passives (Undo
 *  restores them). Shares the attribute dialog's sheet styling. */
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
    dismiss();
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
        ? 'Choose which skill this allocation unlocks support passives for.'
        : 'Choose which skill this node supports. Switching removes the previous skill’s allocated support passives — Undo restores them.'}</p>
      {pending && <p>Path cost: {pathCost(allocation, pending, data, ascendancyId)}</p>}
      {!pending && <p className="attribute-dialog__status">
        Selected: {variantSkillName(data, hubKey, selected) ?? 'None'}</p>}
      <div className="attribute-dialog__options" aria-label="Granted skills">
        {effects.map((effect) => (
          <button key={effect.effect} type="button" className="attribute-dialog__option"
            aria-pressed={selected === effect.effect} onClick={() => choose(effect.effect)}>
            <strong>{effect.grantedSkill.typeLine || effect.grantedSkill.name || `Skill ${effect.effect}`}</strong>
          </button>
        ))}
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
