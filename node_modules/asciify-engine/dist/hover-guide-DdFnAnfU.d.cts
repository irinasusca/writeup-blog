/** Where a hover may act. `all` is the whole artwork; `subject` keeps it on the subject; `outside` keeps it off. */
type HoverScope = 'all' | 'subject' | 'outside';
declare const HOVER_SCOPES: readonly {
    value: HoverScope;
    label: string;
    description: string;
}[];

export { type HoverScope as H, HOVER_SCOPES as a };
