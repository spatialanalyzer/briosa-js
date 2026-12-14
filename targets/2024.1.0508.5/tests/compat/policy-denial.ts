// Existing literals and exhaustive switches compile in both optional modes.
import type {
  CallerPolicyDenialRule,
  OperationRiskFlag,
  PolicyDenialDetails,
  PolicyDenialRule,
} from '../../src/index.js';

const legacy: PolicyDenialDetails = {
  rule: 'profile',
  admissionProfile: 'standard',
  deniedFlag: null,
  requestOptionField: null,
};

function describe(rule: PolicyDenialRule): string {
  switch (rule) {
    case 'unspecified':
    case 'profile':
    case 'flag':
    case 'override':
    case 'exclusive':
    case 'unreviewed':
    case 'unknown':
      return rule;
    default:
      return rule satisfies never;
  }
}
describe(legacy.rule);

declare const detail: PolicyDenialDetails;
const callerRule: CallerPolicyDenialRule | undefined = detail.callerRule;
const literal: 'callerProfile' | 'callerFlag' | undefined = callerRule;
const profile: string | undefined = detail.callerAdmissionProfile;
const flag: OperationRiskFlag | undefined = detail.callerDeniedFlag;
void [literal, profile, flag];
