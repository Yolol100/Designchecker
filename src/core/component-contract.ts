/**
 * Generic design acceptance oracles. A screenshot cannot prove behavior.
 * Actual interaction evidence must be supplied by a controlled browser test.
 */
export type ContractVerdict = { status: 'passed' | 'failed' | 'needs_interaction_test'; failures: string[] };

export interface CarouselSnapshot {
  totalItems: number;
  fullyVisibleItems: number;
  scrollWidth: number;
  clientWidth: number;
  navigationControlCount: number;
}

export interface CarouselContract {
  expectedVisibleItems: number;
  minimumItems: number;
}

export interface CarouselInteractionEvidence {
  nextMoved: boolean;
  keyboardMoved: boolean;
}

export function assessCarouselContract(
  expected: CarouselContract,
  observed: CarouselSnapshot,
  interaction?: CarouselInteractionEvidence
): ContractVerdict {
  const failures: string[] = [];
  if (!Number.isInteger(expected.expectedVisibleItems) || expected.expectedVisibleItems < 1 ||
      !Number.isInteger(expected.minimumItems) || expected.minimumItems < 1) {
    throw new TypeError('Carousel contract must contain positive integer expectations.');
  }
  if (observed.totalItems < expected.minimumItems) failures.push('too_few_items');
  if (observed.fullyVisibleItems !== expected.expectedVisibleItems) failures.push('wrong_visible_item_count');
  if (observed.totalItems > expected.expectedVisibleItems &&
      observed.scrollWidth <= observed.clientWidth + 1) failures.push('not_horizontally_scrollable');
  if (observed.totalItems > expected.expectedVisibleItems &&
      observed.navigationControlCount < 2) failures.push('missing_navigation_controls');
  if (interaction && !interaction.nextMoved) failures.push('next_control_does_not_move');
  if (interaction && !interaction.keyboardMoved) failures.push('keyboard_control_does_not_move');
  return {
    status: failures.length ? 'failed' : !interaction ? 'needs_interaction_test' : 'passed',
    failures
  };
}

export interface ClickOnlyMenuObservation {
  opensOnClick: boolean | null;
  opensOnHover: boolean | null;
  closesOnEscape: boolean | null;
  closesOnOutside: boolean | null;
}

export function assessClickOnlyMenu(observed: ClickOnlyMenuObservation): ContractVerdict {
  const failures: string[] = [];
  if (observed.opensOnClick === false) failures.push('click_does_not_open');
  if (observed.opensOnHover === true) failures.push('hover_opens_menu');
  if (observed.closesOnEscape === false) failures.push('escape_does_not_close');
  if (observed.closesOnOutside === false) failures.push('outside_click_does_not_close');
  const untested = Object.values(observed).some((value) => value === null);
  return { status: failures.length ? 'failed' : untested ? 'needs_interaction_test' : 'passed', failures };
}

export interface ResponsiveObservation {
  viewportWidth: number;
  documentWidth: number;
}

export function assessResponsiveOverflow(rows: ResponsiveObservation[]): ContractVerdict {
  if (!rows.length) return { status: 'needs_interaction_test', failures: [] };
  const failures = rows
    .filter((row) => row.documentWidth > row.viewportWidth + 1 || row.viewportWidth < 1)
    .map((row) => 'horizontal_overflow_at_' + row.viewportWidth);
  return { status: failures.length ? 'failed' : 'passed', failures };
}

/** Opt-in contract for one scoped search task, not every search form on a page. */
export interface SearchStateObservation {
  state: 'hits' | 'empty' | 'retry';
  visibleScopedForms: number;
  submittedAndResultVerified: boolean | null;
}

export function assessSearchStates(rows: SearchStateObservation[], expectedForms = 1): ContractVerdict {
  if (!Number.isInteger(expectedForms) || expectedForms < 1) throw new TypeError('Expected form count must be positive.');
  const failures: string[] = [];
  const seen = new Set<string>();
  let missing = false;
  for (const row of rows) {
    if (seen.has(row.state)) failures.push('duplicate_state_' + row.state);
    seen.add(row.state);
    if (row.visibleScopedForms !== expectedForms) failures.push('wrong_scoped_form_count_' + row.state);
    if (row.submittedAndResultVerified === false) failures.push('search_result_not_verified_' + row.state);
    if (row.submittedAndResultVerified !== true) missing = true;
  }
  missing ||= ['hits', 'empty', 'retry'].some(state => !seen.has(state));
  return { status: failures.length ? 'failed' : missing ? 'needs_interaction_test' : 'passed', failures };
}

export interface ChoiceDestination {
  id: string;
  destination: string;
}

/** Compare explicit shared-data representations; caller supplies resolved destinations. */
export function assessSharedChoices(
  list: ChoiceDestination[], visual: ChoiceDestination[], followedDestinationIds: string[] = []
): ContractVerdict {
  const failures: string[] = [];
  function index(rows: ChoiceDestination[], label: string): Map<string,string> {
    const entries = new Map<string,string>();
    for (const row of rows) {
      if (!row.id.trim() || !row.destination.trim()) failures.push('invalid_' + label + '_entry');
      if (entries.has(row.id)) failures.push('duplicate_' + label + '_id_' + row.id);
      entries.set(row.id, row.destination);
    }
    return entries;
  }
  const a = index(list, 'list'), b = index(visual, 'visual');
  for (const [id, destination] of a) {
    if (!b.has(id)) failures.push('missing_visual_id_' + id);
    else if (b.get(id) !== destination) failures.push('destination_mismatch_' + id);
  }
  for (const id of b.keys()) if (!a.has(id)) failures.push('unexpected_visual_id_' + id);
  const followed = new Set(followedDestinationIds);
  const untested = !a.size || [...a.keys()].some(id => !followed.has(id));
  return { status: failures.length ? 'failed' : untested ? 'needs_interaction_test' : 'passed', failures };
}

/** Supply measured boxes only for visible markers required to remain separately operable. */
export interface MarkerBox {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export function assessDistinctMarkers(rows: MarkerBox[]): ContractVerdict {
  const failures: string[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.id || ids.has(row.id) || ![row.left,row.top,row.right,row.bottom].every(Number.isFinite) ||
        row.right <= row.left || row.bottom <= row.top) failures.push('invalid_marker_' + row.id);
    ids.add(row.id);
  }
  for (let i=0; i<rows.length; i++) for (let j=i+1; j<rows.length; j++) {
    const a=rows[i], b=rows[j];
    if (!a || !b) { failures.push('invalid_marker_pair'); continue; }
    if (Math.min(a.right,b.right)>Math.max(a.left,b.left) &&
        Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)) failures.push('marker_overlap_' + a.id + '_' + b.id);
  }
  return { status: failures.length ? 'failed' : rows.length ? 'passed' : 'needs_interaction_test', failures };
}
