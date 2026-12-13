import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Inline, Label, LoadingButton, SectionMessage, Spinner, Stack, Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { t } from './messages.js';

function App() {
  const [status, setStatus] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke('getPairingStatus').then(setStatus).catch((e) => setError(e.message || String(e)));
  }, []);

  const run = async (name, payload) => {
    setBusy(true);
    setError(null);
    try {
      const res = await invoke(name, payload);
      if (res?.error) setError(t(`pairingError_${res.error}`));
      else {
        setStatus((cur) => ({ ...cur, ...res }));
        setCode('');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!status && !error) return <Spinner />;

  return (
    <Stack space="space.200">
      <Heading size="medium">{t('settingsTitle')}</Heading>
      <Text>{t('settingsIntro')}</Text>
      {status?.paired ? (
        <SectionMessage appearance="success">
          <Text>{status.site ? t('settingsPaired', { site: status.site }) : t('settingsPairedNoSite')}</Text>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="information"><Text>{t('settingsNotPaired')}</Text></SectionMessage>
      )}
      {status?.usage ? <Text size="small">{t('settingsUsage', status.usage)}</Text> : null}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Stack space="space.050">
        <Label labelFor="pairing-code">{t('settingsCodeLabel')}</Label>
        <Textfield id="pairing-code" value={code} onChange={(e) => setCode(e.target.value)} />
      </Stack>
      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!code.trim()} onClick={() => run('savePairing', { code })}>
          {t('settingsSave')}
        </LoadingButton>
        {status?.paired && <Button isDisabled={busy} onClick={() => run('removePairing')}>{t('settingsRemove')}</Button>}
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
