import type * as React from 'react';

/** Status tone of a badge. Use the status vocabulary in README.md. */
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
/** A name from the starter set: Icon.names lists them. */
export type IconName = string;

export interface IconProps { name: IconName; size?: number; strokeWidth?: number; title?: string; className?: string }
export declare function Icon(props: IconProps): React.ReactElement;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  iconRight?: IconName;
  /** Single-key shortcut shown as a hint, e.g. "N". Wire the key yourself. */
  shortcut?: string;
  block?: boolean;
}
export declare function Button(props: ButtonProps): React.ReactElement;

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Required: becomes aria-label and tooltip. */
  label: string;
  variant?: 'ghost' | 'secondary' | 'brand';
  size?: 'sm' | 'md';
  /** Unread dot in danger. */
  dot?: boolean;
}
export declare function IconButton(props: IconButtonProps): React.ReactElement;

export interface BadgeProps { tone?: Tone; icon?: IconName; children?: React.ReactNode; className?: string }
export declare function Badge(props: BadgeProps): React.ReactElement;

export interface SearchFieldProps extends React.InputHTMLAttributes<HTMLInputElement> { label?: string; shortcut?: string; size?: 'md' | 'lg' }
export declare function SearchField(props: SearchFieldProps): React.ReactElement;

export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> { label?: React.ReactNode; description?: React.ReactNode; indeterminate?: boolean }
export declare function Checkbox(props: CheckboxProps): React.ReactElement;

export interface ToggleProps {
  checked?: boolean; defaultChecked?: boolean; onChange?: (next: boolean) => void; disabled?: boolean;
  label?: React.ReactNode; description?: React.ReactNode; trailing?: React.ReactNode; 'aria-label'?: string;
}
export declare function Toggle(props: ToggleProps): React.ReactElement;

export interface SegmentedControlProps { options: { value: string; label: React.ReactNode }[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; label?: string }
export declare function SegmentedControl(props: SegmentedControlProps): React.ReactElement;

export interface FilterChipProps {
  label: string;
  /** Empty: a dashed "add filter" chip. Set: the applied value, shown after a divider. */
  value?: React.ReactNode;
  onClick?: () => void;
  onClear?: () => void;
}
export declare function FilterChip(props: FilterChipProps): React.ReactElement;

export interface OptionCardProps extends React.InputHTMLAttributes<HTMLInputElement> { title: React.ReactNode; description?: React.ReactNode; icon?: IconName }
export declare function OptionCard(props: OptionCardProps): React.ReactElement;

export interface NavItem { id: string; label: string; icon?: IconName; href?: string; count?: number | string; flag?: string; children?: NavItem[] }
export interface SideNavProps {
  account?: { name: string; detail?: string; initials?: string };
  sections: { title?: string; items: NavItem[] }[];
  activeId?: string;
  defaultExpanded?: string[];
  onNavigate?: (id: string) => void;
  onAccountClick?: () => void;
  footer?: React.ReactNode;
  label?: string;
}
export declare function SideNav(props: SideNavProps): React.ReactElement;

export interface TopBarProps { searchPlaceholder?: string; setup?: { label?: string; value: number; onClick?: () => void }; children?: React.ReactNode }
export declare function TopBar(props: TopBarProps): React.ReactElement;

export interface TabItem { id: string; label: React.ReactNode; count?: number | string }
export interface TabsProps { items: TabItem[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; label?: string }
export declare function Tabs(props: TabsProps): React.ReactElement;

export interface FilterTabsProps extends TabsProps { onMore?: () => void }
export declare function FilterTabs(props: FilterTabsProps): React.ReactElement;

export interface PaginationProps { from: number; to: number; total: number; noun?: string; onPrev?: () => void; onNext?: () => void }
export declare function Pagination(props: PaginationProps): React.ReactElement;

export type StepStatus = 'complete' | 'current' | 'upcoming';
export interface StepperProps { steps: { label: string; status?: StepStatus; children?: { label: string; status?: StepStatus }[] }[]; label?: string }
export declare function Stepper(props: StepperProps): React.ReactElement;

export interface Column<Row> {
  key: string; header: React.ReactNode; width?: number | string;
  align?: 'left' | 'right'; mono?: boolean; strong?: boolean; muted?: boolean; truncate?: boolean;
  render?: (row: Row) => React.ReactNode;
}
export interface DataTableProps<Row = any> {
  columns: Column<Row>[]; rows: Row[]; rowKey?: (row: Row) => string;
  selectable?: boolean; selected?: string[]; defaultSelected?: string[]; onSelectionChange?: (keys: string[]) => void;
  rowLabel?: (row: Row) => string; onRowClick?: (row: Row) => void;
  empty?: React.ReactNode; footer?: React.ReactNode; caption?: string;
}
export declare function DataTable<Row = any>(props: DataTableProps<Row>): React.ReactElement;

export interface MetricTileProps { label: string; value: React.ReactNode; sub?: React.ReactNode; info?: string; delta?: { label: string; direction?: 'up' | 'down'; tone?: 'success' | 'danger' | 'neutral' } }
export declare function MetricTile(props: MetricTileProps): React.ReactElement;

export interface ChartCardProps {
  title: string; value?: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode;
  type?: 'bar' | 'line'; stacked?: boolean;
  labels: string[]; series: { name: string; values: number[]; color?: string; dashed?: boolean }[];
  max?: number; formatTick?: (n: number) => string; labelEvery?: number;
  /** Text alternative for screen readers: the takeaway, not the numbers. */
  summary?: string;
}
export declare function ChartCard(props: ChartCardProps): React.ReactElement;

export interface ControlRowProps { icon?: IconName; title: React.ReactNode; description?: React.ReactNode; status?: { label: string; tone: Tone }; trailing?: React.ReactNode; href?: string; onClick?: (e: React.MouseEvent) => void }
export declare function ControlRow(props: ControlRowProps): React.ReactElement;

export interface CopyFieldProps { label?: string; value: string; masked?: boolean; visible?: number }
export declare function CopyField(props: CopyFieldProps): React.ReactElement;

export interface EnvBannerProps { label?: string; children?: React.ReactNode; action?: { label: string; onClick?: () => void } }
export declare function EnvBanner(props: EnvBannerProps): React.ReactElement;

export interface CalloutProps { tone?: 'tip' | 'info' | 'warning' | 'danger'; icon?: IconName; title?: React.ReactNode; children?: React.ReactNode; action?: { label: string; onClick?: () => void }; dismissible?: boolean; onDismiss?: () => void }
export declare function Callout(props: CalloutProps): React.ReactElement | null;

export interface EmptyStateProps { icon?: IconName; title: string; description?: React.ReactNode; action?: React.ReactNode }
export declare function EmptyState(props: EmptyStateProps): React.ReactElement;

export interface PageHeaderProps { title: React.ReactNode; meta?: React.ReactNode; flag?: string; description?: React.ReactNode; actions?: React.ReactNode; tabs?: React.ReactNode }
export declare function PageHeader(props: PageHeaderProps): React.ReactElement;

export interface PanelProps { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; tone?: 'default' | 'sunken'; flush?: boolean; children?: React.ReactNode }
export declare function Panel(props: PanelProps): React.ReactElement;

export interface FeatureCardProps { icon?: IconName; title: string; description?: React.ReactNode; action?: { label: string; onClick?: () => void; external?: boolean } }
export declare function FeatureCard(props: FeatureCardProps): React.ReactElement;

export interface FlowStepsProps {
  trigger: React.ReactNode; eyebrow?: string;
  steps: ({ icon?: IconName; title: React.ReactNode; detail?: React.ReactNode; actions?: React.ReactNode } | { wait: React.ReactNode })[];
}
export declare function FlowSteps(props: FlowStepsProps): React.ReactElement;

/** Props every form field shares. */
export interface FieldProps {
  label?: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; optional?: boolean; id?: string; className?: string;
}

export interface TextFieldProps extends FieldProps, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'width'> {
  /** Text or node inside the box before the value: "KES", "+254". */
  prefix?: React.ReactNode;
  /** Text or node inside the box after the value: "members", "%". */
  suffix?: React.ReactNode;
  /** short (200px) for codes and PINs, medium (320px) for phones, dates and amounts; full width when unset. */
  width?: 'short' | 'medium';
  /** Monospaced value, for identifiers. */
  mono?: boolean;
}
export declare function TextField(props: TextFieldProps): React.ReactElement;

/** TextField with type="date"; value is an ISO date (2027-01-15). Defaults to width="medium". */
export declare function DateField(props: TextFieldProps): React.ReactElement;

export interface SelectFieldProps extends FieldProps, Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'width'> {
  options: (string | { value: string; label: string; disabled?: boolean })[];
  placeholder?: string;
  width?: 'short' | 'medium';
}
export declare function SelectField(props: SelectFieldProps): React.ReactElement;

export interface TextAreaProps extends FieldProps, React.TextareaHTMLAttributes<HTMLTextAreaElement> {}
/** Shows a live "n of max characters" count when maxLength is set. */
export declare function TextArea(props: TextAreaProps): React.ReactElement;

export interface RadioGroupProps extends FieldProps {
  name?: string;
  options: { value: string; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean }[];
  value?: string; defaultValue?: string; onChange?: (value: string) => void;
  /** Lay options out in a row: for two or three one-word options. */
  inline?: boolean;
}
export declare function RadioGroup(props: RadioGroupProps): React.ReactElement;

export interface UploadedFile { name: string; size?: string; status?: 'done' | 'uploading' | 'error'; progress?: number; error?: string }
export interface FileDropProps extends FieldProps {
  accept?: string; acceptLabel?: string; multiple?: boolean;
  files?: UploadedFile[];
  onSelect?: (files: File[]) => void;
  onRemove?: (file: UploadedFile) => void;
}
export declare function FileDrop(props: FileDropProps): React.ReactElement;

export interface FormSectionProps { title: React.ReactNode; description?: React.ReactNode; columns?: 1 | 2; children?: React.ReactNode; className?: string }
/** In a two-column section, give a field className="bs-span-full" to take the whole row. */
export declare function FormSection(props: FormSectionProps): React.ReactElement;

export interface ActionBarProps { status?: React.ReactNode; sticky?: boolean; children?: React.ReactNode; className?: string }
export declare function ActionBar(props: ActionBarProps): React.ReactElement;

export interface DescriptionListProps {
  items: { label: React.ReactNode; value?: React.ReactNode; mono?: boolean; full?: boolean }[];
  columns?: 1 | 2 | 3; className?: string;
}
export declare function DescriptionList(props: DescriptionListProps): React.ReactElement;

export interface TimelineProps { items: { title: React.ReactNode; meta?: React.ReactNode; body?: React.ReactNode; icon?: IconName; tone?: Tone }[]; className?: string }
export declare function Timeline(props: TimelineProps): React.ReactElement;

export interface UsageMeterProps {
  label: string; used: number; limit: number;
  /** Formats amounts; KES with thousands separators by default. */
  format?: (n: number) => string;
  /** Overrides the automatic tone (warning at 80%, danger at 100%). */
  tone?: 'brand' | 'warning' | 'danger';
  note?: React.ReactNode; className?: string;
}
export declare function UsageMeter(props: UsageMeterProps): React.ReactElement;

export interface OverlayProps {
  open: boolean;
  onClose?: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons, safe action first and the commitment last. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  /** false: no close button, no Escape, no backdrop click. For a decision that must be answered. */
  dismissible?: boolean;
  /** CSS selector of the element to focus on open; defaults to the first focusable element. */
  initialFocus?: string;
  /** false: do not move focus on open or restore it on close (static previews only). */
  autoFocus?: boolean;
  /** false: leave page scroll unlocked. */
  lockScroll?: boolean;
  className?: string;
}
export interface DialogProps extends OverlayProps {
  /** danger: danger icon and the alertdialog role, for destructive decisions. */
  tone?: 'default' | 'danger';
  icon?: IconName;
  size?: 'sm' | 'md' | 'lg';
}
export declare function Dialog(props: DialogProps): React.ReactElement | null;

export interface DrawerProps extends OverlayProps {
  /** Which record: its name and number, above the title. */
  eyebrow?: React.ReactNode;
  /** A line at the left of the footer ("Changes are recorded in the member's activity."). */
  status?: React.ReactNode;
  size?: 'md' | 'lg';
}
export declare function Drawer(props: DrawerProps): React.ReactElement | null;

declare global {
  interface Window {
    BimaStack: {
      Icon: typeof Icon & { names: string[] }; Button: typeof Button; IconButton: typeof IconButton; Badge: typeof Badge;
      SearchField: typeof SearchField; Checkbox: typeof Checkbox; Toggle: typeof Toggle; SegmentedControl: typeof SegmentedControl; FilterChip: typeof FilterChip; OptionCard: typeof OptionCard;
      SideNav: typeof SideNav; TopBar: typeof TopBar; Tabs: typeof Tabs; FilterTabs: typeof FilterTabs; Pagination: typeof Pagination; Stepper: typeof Stepper;
      DataTable: typeof DataTable; MetricTile: typeof MetricTile; ChartCard: typeof ChartCard; ControlRow: typeof ControlRow; CopyField: typeof CopyField;
      EnvBanner: typeof EnvBanner; Callout: typeof Callout; EmptyState: typeof EmptyState;
      PageHeader: typeof PageHeader; Panel: typeof Panel; FeatureCard: typeof FeatureCard; FlowSteps: typeof FlowSteps;
      TextField: typeof TextField; SelectField: typeof SelectField; DateField: typeof DateField; TextArea: typeof TextArea; RadioGroup: typeof RadioGroup; FileDrop: typeof FileDrop;
      FormSection: typeof FormSection; ActionBar: typeof ActionBar; DescriptionList: typeof DescriptionList; Timeline: typeof Timeline; UsageMeter: typeof UsageMeter;
      Dialog: typeof Dialog; Drawer: typeof Drawer;
    };
  }
}

export type LifecycleStatus = 'quoted' | 'pending' | 'failsafe' | 'live' | 'reversal' | 'suspended' | 'renewal' | 'lapsed' | 'cancelled' | 'expired' | 'reversed';
/** Lifecycle status of a policy, member or endorsement: a dot, the word, and a countdown while in failsafe. */
export interface StatusChipProps {
  status: LifecycleStatus;
  /** ISO time the failsafe window ends; shows the time left on a `failsafe` chip. */
  endsAt?: string;
  /** Override the clock (ms since epoch), for previews and tests. */
  now?: number;
  /** Replace the standard word only for a qualified state, such as "Live · failsafe (renewal)". */
  label?: string;
  size?: 'sm' | 'md';
  title?: string;
  className?: string;
}
export declare function StatusChip(props: StatusChipProps): React.ReactElement;

/** The BimaStack mark, alone or with the wordmark set in the display face. */
export interface LogoProps { variant?: 'lockup' | 'mark'; size?: number; product?: string; className?: string }
export declare function Logo(props: LogoProps): React.ReactElement;

/** A short confirmation after an action: what happened, and an undo or view link where one exists. */
export interface ToastProps {
  tone?: 'success' | 'info' | 'warning' | 'danger';
  title?: React.ReactNode; children?: React.ReactNode; icon?: IconName;
  action?: { label: string; onClick: () => void };
  /** Called on the close button and when the timer runs out (6 s by default; danger toasts never time out). */
  onDismiss?: () => void; duration?: number; className?: string;
}
export declare function Toast(props: ToastProps): React.ReactElement;
/** Fixed bottom-right stack that holds Toasts and announces them politely. */
export interface ToastRegionProps { children?: React.ReactNode }
export declare function ToastRegion(props: ToastRegionProps): React.ReactElement;
