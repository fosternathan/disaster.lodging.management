import { makeStyles, tokens } from '@fluentui/react-components';

/** Layout shared by the contract dialog's tab panels. */
export const useTabStyles = makeStyles({
  row: { display: 'flex', gap: '16px', flexWrap: 'wrap' },
  sectionLabel: { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold, marginTop: '8px' },
  tabPanel: { display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '20px', minHeight: '360px' },
});
