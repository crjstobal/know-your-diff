import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, CodeBlock, Heading, Inline, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { t } from './messages.js';

const JQL_EXAMPLES = [
  'comprehensionStatus = "unverified"',
  'comprehensionAgent is not EMPTY AND comprehensionStatus != "verified"',
  'comprehensionReviewer = currentUser()',
].join('\n');

function App() {
  const [code, setCode] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rotated, setRotated] = useState(false);

  const handle = (d) => (d?.error ? setError(d.error) : setCode(d.code));

  useEffect(() => {
    invoke('getPairing').then(handle).catch((e) => setError(e.message || String(e)));
  }, []);

  const rotate = async () => {
    setBusy(true);
    try {
      handle(await invoke('rotatePairing'));
      setRotated(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.200">
      <Heading size="medium">{t('adminTitle')}</Heading>
      <Text>{t('adminIntro')}</Text>
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      {!code && !error && <Spinner />}
      {code && <CodeBlock text={code} language="text" showLineNumbers={false} shouldWrapLongLines />}
      <SectionMessage appearance="warning"><Text>{t('adminSecret')}</Text></SectionMessage>
      {rotated && <SectionMessage appearance="success"><Text>{t('rotated')}</Text></SectionMessage>}
      <Inline>
        <Button onClick={rotate} isDisabled={busy}>{t('rotate')}</Button>
      </Inline>
      <Text>{t('adminJql')}</Text>
      <CodeBlock text={JQL_EXAMPLES} language="sql" showLineNumbers={false} />
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
