import type { LodgingRequestActionType } from '../../api/types';
import { EMPTY_INTAKE, type DrNewClient, type DrRequestIntake, type SubmitDrRequest } from './drRequests.api';

/** Sentinel for the "enter a new Head of Household" entry in the client picker. */
export const NEW_CLIENT_OPTION = 'new';

export const CLIENT_REQUEST_TYPES: { value: LodgingRequestActionType; label: string }[] = [
  { value: 'New', label: 'New request' },
  { value: 'Extension', label: 'Extension' },
  { value: 'LockOut', label: 'Lock Out' },
  { value: 'RoomHotelMove', label: 'Room/Hotel Move' },
  { value: 'CheckOut', label: 'Check Out' },
];

export const MULTI_ROOM_REASONS: Record<string, string[]> = {
  'Household Composition': ['Multi-Generational Household', 'Age/Gender makeup of family', 'Multiple households under 1 reservation', 'Separate RCCare Case under 1 reservation'],
  'ADA Compliance': ['Stay in care-taker', 'Sensitivity to stimulus', 'Service Animal'],
  'Separate Rooms Recommended': ['Bed composition', 'Domestic disputes', 'COVID isolations', 'Medical condition or medical equipment needs'],
};

export interface DrRequestFormState {
  disasterResponseId: number | null;
  isStaff: boolean;
  actionType: LodgingRequestActionType;
  /** An existing client's id as a string, NEW_CLIENT_OPTION, or '' when nothing is chosen. */
  clientChoice: string;
  newClient: { firstName: string; lastName: string; rcCareCaseNumber: string; numberOfPeople: number; numberOfPets: number; petTypes: string; numberOfVehicles: number };
  requestDate: string;
  numberOfRooms: number;
  needsAdaRoom: boolean;
  staffConferenceRoomsNeeded: number;
  lengthOfStayDays: number;
  notes: string;
  intake: DrRequestIntake;
}

export function emptyFormState(submitterName = ''): DrRequestFormState {
  return {
    disasterResponseId: null,
    isStaff: false,
    actionType: 'New',
    clientChoice: '',
    newClient: { firstName: '', lastName: '', rcCareCaseNumber: '', numberOfPeople: 1, numberOfPets: 0, petTypes: '', numberOfVehicles: 0 },
    requestDate: '',
    numberOfRooms: 1,
    needsAdaRoom: false,
    staffConferenceRoomsNeeded: 0,
    lengthOfStayDays: 0,
    notes: '',
    intake: { ...EMPTY_INTAKE, submitterName },
  };
}

const blank = (v: string | null | undefined) => !v || v.trim().length === 0;

/** The wizard's steps, in order. */
export const WIZARD_STEPS = ['request', 'who', 'details', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** The required fields that are still empty, grouped by the wizard step that asks for them, in form order. */
export function missingFieldsByStep(f: DrRequestFormState): Record<WizardStep, string[]> {
  const by: Record<WizardStep, string[]> = { request: [], who: [], details: [], review: [] };
  const i = f.intake;
  if (!f.disasterResponseId) by.request.push('Disaster Response');

  if (f.isStaff) {
    if (blank(i.responderNames)) by.who.push('Responder name(s)');
    if (blank(i.groupActivity)) by.who.push('Group / Activity');
    if (blank(i.newWorkLocation)) by.details.push('New Work Location');
    if (blank(f.requestDate)) by.details.push('New Lodging Start Date');
    if (i.nightShift === null) by.details.push('Night shift');
    if (i.airTravel === null) by.details.push('Air travel');
  } else {
    const d = by.details;
    if (!f.clientChoice) by.who.push('Head of Household');
    if (f.clientChoice === NEW_CLIENT_OPTION) {
      if (blank(f.newClient.firstName)) by.who.push('First name');
      if (blank(f.newClient.lastName)) by.who.push('Last name');
    }
    switch (f.actionType) {
      case 'New':
        if (blank(i.desiredLocation)) d.push('Where should the client be housed');
        if (blank(f.requestDate)) d.push('Lodging start date');
        if (f.numberOfRooms > 1 && blank(i.multiRoomReason)) d.push('Why multiple rooms');
        if (f.numberOfRooms > 1 && !blank(i.multiRoomReason) && blank(i.multiRoomSupportingReason)) d.push('Supporting reason');
        break;
      case 'RoomHotelMove':
        if (blank(i.desiredLocation)) d.push('Where should the client be housed');
        if (blank(f.requestDate)) d.push('Lodging start date');
        break;
      case 'Extension':
        if (blank(i.currentLocation)) d.push('Current location');
        if (blank(i.currentRoomNumber)) d.push('Current room number');
        if (!i.extensionDays) d.push('How long to extend');
        break;
      case 'LockOut':
        if (blank(i.eventDate)) d.push('Lock out date');
        if (blank(i.eventReason)) d.push('Lock out reason');
        break;
      case 'CheckOut':
        if (blank(i.eventDate)) d.push('Check out date');
        if (blank(i.currentLocation)) d.push('Current location');
        if (blank(i.currentRoomNumber)) d.push('Current room number');
        break;
    }
  }
  if (blank(i.submitterName)) by.review.push('Your name');
  return by;
}

/** The required fields that are still empty, in form order. Empty means the form can be submitted. */
export function missingFields(f: DrRequestFormState): string[] {
  const by = missingFieldsByStep(f);
  return WIZARD_STEPS.flatMap((s) => by[s]);
}

const orNull = (v: string) => (v.trim().length === 0 ? null : v.trim());

/** Builds the API payload. Fields that do not apply to the chosen kind/type are dropped so stale answers are never sent. */
export function toSubmitRequest(f: DrRequestFormState): SubmitDrRequest {
  const i = f.intake;
  const isNewClientChoice = f.clientChoice === NEW_CLIENT_OPTION;
  const newClient: DrNewClient | null = !f.isStaff && isNewClientChoice
    ? {
        firstName: f.newClient.firstName.trim(),
        lastName: f.newClient.lastName.trim(),
        rcCareCaseNumber: orNull(f.newClient.rcCareCaseNumber),
        numberOfPeople: f.newClient.numberOfPeople,
        numberOfPets: f.newClient.numberOfPets,
        petTypes: f.newClient.numberOfPets > 0 ? orNull(f.newClient.petTypes) : null,
        numberOfVehicles: f.newClient.numberOfVehicles,
      }
    : null;

  const type = f.isStaff ? 'Modification' : f.actionType;
  const datedByRequest = f.isStaff || type === 'New' || type === 'RoomHotelMove';
  const intake: DrRequestIntake = {
    ...EMPTY_INTAKE,
    submitterName: i.submitterName?.trim() ?? null,
    submitterPhone: orNull(i.submitterPhone ?? ''),
  };
  if (f.isStaff) {
    Object.assign(intake, {
      responderNames: i.responderNames?.trim() ?? null,
      groupActivity: i.groupActivity?.trim() ?? null,
      newWorkLocation: i.newWorkLocation?.trim() ?? null,
      nightsOrCheckOut: orNull(i.nightsOrCheckOut ?? ''),
      sleptLastNight: orNull(i.sleptLastNight ?? ''),
      nightShift: i.nightShift,
      airTravel: i.airTravel,
      airport: i.airTravel ? orNull(i.airport ?? '') : null,
      flightDeparture: i.airTravel ? orNull(i.flightDeparture ?? '') : null,
    });
  } else {
    intake.isNewClient = isNewClientChoice;
    if (type === 'New' || type === 'RoomHotelMove') intake.desiredLocation = orNull(i.desiredLocation ?? '');
    if (type === 'New' && f.numberOfRooms > 1) {
      intake.multiRoomReason = i.multiRoomReason;
      intake.multiRoomSupportingReason = i.multiRoomSupportingReason;
    }
    if (type === 'RoomHotelMove' || type === 'Extension' || type === 'CheckOut' || (type === 'New' && isNewClientChoice)) {
      intake.currentLocation = orNull(i.currentLocation ?? '');
    }
    if (type === 'Extension' || type === 'CheckOut') intake.currentRoomNumber = orNull(i.currentRoomNumber ?? '');
    if (type === 'Extension') intake.extensionDays = i.extensionDays;
    if (type === 'LockOut' || type === 'CheckOut') {
      intake.eventDate = orNull(i.eventDate ?? '');
      intake.eventReason = type === 'LockOut' ? orNull(i.eventReason ?? '') : null;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  return {
    disasterResponseId: f.disasterResponseId ?? 0,
    isStaff: f.isStaff,
    actionType: type,
    clientId: !f.isStaff && f.clientChoice && !isNewClientChoice ? Number(f.clientChoice) : null,
    newClient,
    requestDate: datedByRequest ? f.requestDate : (intake.eventDate ?? today),
    numberOfRooms: f.isStaff ? 0 : f.numberOfRooms,
    needsAdaRoom: !f.isStaff && f.needsAdaRoom,
    staffConferenceRoomsNeeded: f.isStaff ? f.staffConferenceRoomsNeeded : 0,
    lengthOfStayDays: f.isStaff ? 0 : f.lengthOfStayDays,
    notes: orNull(f.notes),
    intake,
  };
}
