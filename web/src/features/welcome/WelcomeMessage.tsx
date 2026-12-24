import { useId, useMemo, useState } from 'react';
import { Button, Card, makeStyles, tokens } from '@fluentui/react-components';
import { ChevronDownRegular, ChevronUpRegular } from '@fluentui/react-icons';
import { isRichTextEmpty, sanitizeHtml } from '../../components/RichTextEditor';
import { useWelcomeMessage } from './welcome.api';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', marginBottom: '20px' },
  card: { alignSelf: 'stretch' },
  body: {
    maxHeight: '50vh',
    overflowY: 'auto',
    '& h1, & h2, & h3, & p, & ul, & ol': { marginTop: 0, marginBottom: '8px' },
    '& a': { color: tokens.colorBrandForegroundLink },
    // A table with a single row is page layout, not data: show its cells as borderless columns with a divider between
    // them, stacked on narrow screens. !important beats the cell borders the sanitizer writes inline.
    '& > table': { width: '100%' },
    '& > table > tbody > tr:only-child > td': {
      border: 'none !important',
      padding: '0 16px !important',
      '@media (max-width: 700px)': { display: 'block', padding: '0 !important' },
    },
    '& > table > tbody > tr:only-child > td:first-child': { paddingLeft: '0 !important' },
    '& > table > tbody > tr:only-child > td:first-child:not(:last-child)': { width: '60%' },
    '& > table > tbody > tr:only-child > td + td': {
      borderLeft: `1px solid ${tokens.colorNeutralStroke2} !important`,
      '@media (max-width: 700px)': { borderLeft: 'none !important' },
    },
  },
});

/** Collapsible welcome message, always opening expanded. Shows nothing when the message is blank or cannot be loaded. */
export function WelcomeMessage() {
  const styles = useStyles();
  const bodyId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const { data } = useWelcomeMessage();
  const html = useMemo(() => sanitizeHtml(data), [data]);

  if (isRichTextEmpty(html)) return null;

  return (
    <div className={styles.root}>
      <Button
        appearance="subtle"
        size="small"
        icon={collapsed ? <ChevronDownRegular /> : <ChevronUpRegular />}
        iconPosition="after"
        aria-expanded={!collapsed}
        aria-controls={bodyId}
        onClick={() => setCollapsed((v) => !v)}
      >
        {collapsed ? 'Show welcome message' : 'Hide welcome message'}
      </Button>
      <Card id={bodyId} className={styles.card} style={collapsed ? { display: 'none' } : undefined}>
        <div className={styles.body} dangerouslySetInnerHTML={{ __html: html }} />
      </Card>
    </div>
  );
}
