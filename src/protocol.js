import { defineMessageContract } from '@brynn/ext-core/messaging';

export const BILI_PROTOCOL = defineMessageContract({
  'state-request': {},
  'save-state': { fields: { enabled: 'boolean' } },
  'toggle-enabled': { fields: { enabled: 'boolean' } },
});
