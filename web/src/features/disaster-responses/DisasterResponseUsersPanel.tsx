import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input, MessageBar, MessageBarBody, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { useDisasterResponseUsers, useSetDisasterResponseUsers } from './disasterResponses.api';

const useStyles = makeStyles({
  panel: { display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px' },
  addRow: { display: 'flex', gap: '8px', alignItems: 'end' },
  grow: { flexGrow: 1, minWidth: 0 },
  list: { display: 'flex', flexDirection: 'column', gap: '4px' },
  item: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '2px 8px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
});

const EMAIL = /^[^\s@]+@[^\s@]+$/;

/**
 * DR-only users assigned to this Disaster Response, by sign-in email. A user can be assigned to several DRs
 * (add them on each one). Saved on its own, independent of the dialog's Save button.
 */
export function DisasterResponseUsersPanel({ disasterResponseId }: { disasterResponseId: number }) {
  const styles = useStyles();
  const { data, isLoading, isError } = useDisasterResponseUsers(disasterResponseId);
  const save = useSetDisasterResponseUsers();
  const [emails, setEmails] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);

  // Land in add mode: the dialog moves focus when it opens, so focus the email box just after that.
  useEffect(() => {
    const timer = setTimeout(() => emailInput.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (data && !dirty) setEmails(data);
  }, [data, dirty]);

  const normalized = draft.trim().toLowerCase();
  const draftValid = EMAIL.test(normalized);
  const add = () => {
    if (!draftValid) return;
    if (!emails.includes(normalized)) setEmails([...emails, normalized].sort());
    setDraft('');
    setDirty(true);
  };

  if (isLoading) return <Spinner label="Loading users" />;
  if (isError) return <MessageBar intent="error"><MessageBarBody>Could not load the users for this Disaster Response.</MessageBarBody></MessageBar>;

  return (
    <div className={styles.panel}>
      <Text>
        These DR users can submit Lodging Requests for this Disaster Response and see every request on it. To give someone several
        DRs, add them to each one. They also need to be in the DR Users group in Settings.
      </Text>
      <div className={styles.addRow}>
        <Field label="User email" className={styles.grow} validationMessage={draft && !draftValid ? 'Enter a valid email address' : undefined}>
          <Input
            ref={emailInput}
            value={draft}
            type="email"
            placeholder="name@example.org"
            onChange={(_, d) => setDraft(d.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        </Field>
        <Button icon={<AddRegular />} disabled={!draftValid} onClick={add}>Add</Button>
      </div>
      {emails.length === 0 ? (
        <MessageBar intent="info"><MessageBarBody>No DR users are assigned to this Disaster Response.</MessageBarBody></MessageBar>
      ) : (
        <div className={styles.list} role="list" aria-label="Assigned DR users">
          {emails.map((email) => (
            <div key={email} className={styles.item} role="listitem">
              <Text>{email}</Text>
              <Button
                appearance="subtle"
                icon={<DeleteRegular />}
                aria-label={`Remove ${email}`}
                onClick={() => {
                  setEmails(emails.filter((e) => e !== email));
                  setDirty(true);
                }}
              />
            </div>
          ))}
        </div>
      )}
      {save.isError && <MessageBar intent="error"><MessageBarBody>The users could not be saved.</MessageBarBody></MessageBar>}
      <div>
        <Button
          appearance="primary"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate({ id: disasterResponseId, emails }, { onSuccess: (saved) => { setEmails(saved); setDirty(false); } })}
        >
          Save users
        </Button>
      </div>
    </div>
  );
}
