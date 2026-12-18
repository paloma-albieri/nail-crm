import "./register";

export { AUTOMATION_KEYS, AUTOMATION_PURPOSE, type AutomationKey } from "./domain/rules";
export { automationRuleSchema, messageTemplateSchema, toHours, type AutomationRuleInput } from "./schemas";
export {
  countSetupWarnings,
  getTemplates,
  listAutomationActivity,
  listAutomationRules,
  listUpcomingJobs,
  type ActivityEntry,
  type AutomationRule,
  type TemplateView,
  type UpcomingJob,
} from "./application/management";
export { processNotificationJobs } from "./application/runner";
export { sampleValues } from "./application/samples";
export {
  resetMessageTemplateAction,
  saveMessageTemplateAction,
  updateAutomationRuleAction,
} from "./application/actions";
export { ActivityList } from "./presentation/activity-list";
export { RuleForm } from "./presentation/rule-form";
export { TemplateEditor } from "./presentation/template-editor";
