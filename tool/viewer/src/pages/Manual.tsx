import { t } from '../lib/lang';
import { useState } from 'react';
import { Section } from '../components/Badges';
import { restoreVerifyBanner } from '../components/VerifyBanner';
import { restoreSuggestionNote } from '../components/SuggestionNote';

const ITEMS = [
  {
    title: t('How to start'),
    command: t('Use Linehead to track this project'),
    body: t('The AI will set up .thread/ and write the first event card, then record as you work.'),
  },
  {
    title: t('How to record an idea'),
    command: t('Note this: ...'),
    body: t("The AI decides whether it's an event, decision, or suggestion. You don't need to pick a file."),
  },
  {
    title: t('How to look back'),
    command: t('Show me event 12'),
    body: t("Say the ID from the viewer out loud to the AI. IDs are globally unique and never reused, so a slip won't point to the wrong thing."),
  },
  {
    title: t('How to record less'),
    command: t('Text-only flow steps / no flow steps'),
    body: t('Text is the default. Say "no flow steps" to keep only events and cards — the leanest option. Linehead does not store screenshots.'),
  },
  {
    title: t('How to see the figure'),
    command: t('Draw a figure for this project'),
    body: t('The AI reads your project materials and draws a custom overview as an SVG. Click Figures on the left to see it; it travels with the project.'),
  },
];

export default function Manual({ projectKey }: { projectKey?: string | null }) {
  const [restored, setRestored] = useState(false);
  const restore = () => {
    restoreVerifyBanner(projectKey || 'snapshot');
    restoreSuggestionNote(projectKey || 'snapshot');
    setRestored(true);
  };

  return (
    <Section title={t("Guide")} hint={t("A few things worth knowing")}>
      <div className="manual-grid">
        {ITEMS.map((item, index) => (
          <article key={item.title} className="manual-item">
            <div className="manual-index">{index + 1}</div>
            <h3>{item.title}</h3>
            <code className="manual-command">{item.command}</code>
            <p>{item.body}</p>
          </article>
        ))}
      </div>

      <div className="manual-notes">
        <h3>{t("About IDs")}</h3>
        <p>{t("Every event has a short ID, like")}<span className="node-id">#12</span>{t("IDs only go up; a deleted ID is never reassigned.")}</p>

        <h3>{t('About "Auto-adopted"')}</h3>
        <p>{t("Not objecting doesn't mean you agreed. In the viewer, \"Auto-adopted\" and \"Accepted\" look different — the former is marked \"not explicitly approved by user\".")}</p>

        <h3>{t("Why this is read-only")}</h3>
        <p>{t("The viewer writes no files, calls no AI, and has no button that changes the ledger. If you disagree with something, say so in your chat — the AI makes the change.")}</p>

        <h3>{t("Two flow-step modes")}</h3>
        <p>
          <span className="mono">off</span> {t('keeps only events and cards;')}
          <span className="mono">text</span> {t('records text-only status for each step (default). The config field is still called sceneMap — a historical name. Linehead does not store screenshots.')}
        </p>

        <h3>{t("Half-finished projects work too")}</h3>
        <p>{t("You don't start from zero. The first time you say ")}<span className="mono">{t("Use Linehead to track this project")}</span>{t("), the AI reads your existing code and adds one event summarizing where things stand, numbering from 1, and keeps recording from there.")}</p>

        <h3>{t("Linehead is a backup record for the AI")}</h3>
        <p>{t("While you work, the AI gets by on conversation context and its own memory; Linehead isn't something it must read every session, but a ledger to check when unsure: a summary first, then a single card only if needed.")}</p>

        <h3>{t("Feature changes must be told to the AI to update")}</h3>
        <p>{t("Feature status isn't computed from code — it's derived from the flow cards below. A step only changes when you or the AI records it. Auto-syncing with code isn't possible and isn't advised — it adds AI load and invites wrong guesses.")}</p>

        <h3>{t("Interface language")}</h3>
        <p>{t("Language switch (top right) changes the interface only. Ledger content you or the AI wrote stays exactly as written — it is never translated.")}</p>

        <h3>{t("Restore dismissed tips")}</h3>
        <p>
          {t('The "Done ≠ verified" tip at the top of Timeline/Branches and the "Auto-adopted" tip at the top of Suggestions can both be restored here.')}
          <button type="button" className="link-button" onClick={restore} disabled={restored}>
            {restored ? t('Restored (check the pages)') : t('Restore dismissed tips')}
          </button>
        </p>
      </div>
    </Section>
  );
}
