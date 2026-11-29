import { Button } from '@/components/Button';
import './AskPanel.css';

export type AskContent = {
  /** What the user is looking at; Ask uses it as context. */
  context: string;
  question: string;
  answer: string;
  sources?: string[];
  actions?: string[];
};

const defaultSources = ['Campaign: A4 wave 3', 'Sequence step 2', 'Proof PV-A4-01'];
const defaultActions = [
  'Draft a new step 2 angle (goes to Inbox)',
  'Open PV-A4-01 to refresh it',
  'Show the 41 affected drafts',
];

export function AskPanel({ content, onClose }: { content: AskContent; onClose: () => void }) {
  const sources = content.sources ?? defaultSources;
  const actions = content.actions ?? defaultActions;
  return (
    <aside aria-label="Ask" className="ask">
      <div className="ask__head">
        <div>
          <div style={{ font: '600 16px var(--font-display)', color: 'var(--color-heading)' }}>Ask</div>
          <div className="muted-sm">Looking at: {content.context}</div>
        </div>
        <button type="button" className="ask__close" aria-label="Close Ask" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="ask__body">
        <div className="ask__q">{content.question}</div>
        <div className="ask__a">{content.answer}</div>
        <div className="stack" style={{ gap: 6 }}>
          <div className="ask__label">Used</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {sources.map((s) => (
              <a key={s} href="#" className="ask__chip">
                {s}
              </a>
            ))}
          </div>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <div className="ask__label">Next steps</div>
          {actions.map((a) => (
            <button key={a} type="button" className="ask__action">
              {a}
            </button>
          ))}
          <div className="muted-sm">Drafts go to the Inbox for approval. Ask never sends anything itself.</div>
        </div>
      </div>
      <form className="ask__form" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="askbox" className="visually-hidden">
          Ask a question
        </label>
        <input id="askbox" type="text" placeholder="Ask about any account, campaign or number" />
        <Button variant="primary" size="lg" type="submit">
          Send
        </Button>
      </form>
    </aside>
  );
}
