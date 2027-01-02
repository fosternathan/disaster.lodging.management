export type DisasterResponseStatus = 'Open' | 'Closed';
export type ClientStatus = 'New' | 'Assigned' | 'CheckedIn' | 'CheckedOut' | 'LockedOut';
// Lookup codes: the built-ins are listed for autocomplete, but admins can add more (Lookups screen), so any string is valid.
export type CancellationPolicy = 'Hours24' | 'Hours48' | 'Hours72' | 'Hours73Plus' | (string & {});
export type PaymentMethod = 'DirectBill' | 'CreditCard' | (string & {});
export type ReservationType = 'Client' | 'Ftap' | 'Staff' | 'Oc' | (string & {});
export type LodgingRequestActionType =
  | 'New' | 'CheckIn' | 'CheckOut' | 'Extension' | 'LockOut' | 'Modification' | 'Cancellation' | 'RoomHotelMove' | (string & {});
export type LodgingRequestStatus = 'New' | 'InProgress' | 'Completed' | 'Cancelled' | 'OnHold' | 'Validate' | (string & {});
export type ContractStatus = 'Draft' | 'Sent' | 'Executed' | 'Error' | 'Voided';
export type ContractAvailability = 'Active' | 'Inactive' | 'Archived';

export interface FeatureFlag {
  id: number;
  featureKey: string;
  isEnabled: boolean;
}

export interface DisasterResponse {
  id: number;
  name: string;
  drNumber: number;
  fiscalYear: number;
  droNumber: string;
  status: DisasterResponseStatus;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  featureFlags: FeatureFlag[];
  /** Whether DR users can raise Staff / Client requests on this DR. */
  allowStaffRequests: boolean;
  allowClientRequests: boolean;
  /** Number of DR users assigned to this Disaster Response. */
  userCount: number;
  /** The row version this record had when it was read; sent back so a save fails if someone else changed it meanwhile. */
  rowVersion?: string | null;
}

export interface UpsertDisasterResponse {
  name: string;
  drNumber: number;
  fiscalYear: number;
  status: DisasterResponseStatus;
  allowStaffRequests: boolean;
  allowClientRequests: boolean;
  rowVersion?: string | null;
}

export interface Hotel {
  id: number;
  name: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  stateCode?: string | null;
  zipCode?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  arePetsAllowed: boolean;
  notes?: string | null;
  defaultSingleRoomCount: number;
  defaultDoubleRoomCount: number;
  defaultAdaRoomCount: number;
  defaultConferenceRoomCount: number;
  defaultPaymentMethod?: PaymentMethod | null;
  defaultCancellationPolicy?: CancellationPolicy | null;
  /** Geocoded server-side from the address (Azure Maps) — null until first successfully geocoded. */
  latitude?: number | null;
  longitude?: number | null;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** The row version this record had when it was read; sent back so a save fails if someone else changed it meanwhile. */
  rowVersion?: string | null;
}

export type UpsertHotel = Omit<Hotel, 'id' | 'latitude' | 'longitude' | 'createdAtUtc' | 'createdBy' | 'modifiedAtUtc' | 'modifiedBy'>;

export interface Client {
  id: number;
  disasterResponseId: number;
  disasterResponseName?: string | null;
  initialLodgingRequestId?: string | null;
  firstName: string;
  lastName: string;
  status: ClientStatus;
  notes?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  lockoutDate?: string | null;
  lockoutReason?: string | null;
  roomNumber?: string | null;
  numberOfPeople: number;
  numberOfVehicles: number;
  numberOfPets: number;
  petTypes?: string | null;
  otherPetType?: string | null;
  currentLocation?: string | null;
  rcCareCaseNumber?: string | null;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  numberOfRooms: number;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** The row version this record had when it was read; sent back so a save fails if someone else changed it meanwhile. */
  rowVersion?: string | null;
}

export interface UpsertClient {
  disasterResponseId: number;
  firstName: string;
  lastName: string;
  notes?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  lockoutDate?: string | null;
  lockoutReason?: string | null;
  roomNumber?: string | null;
  numberOfPeople: number;
  numberOfVehicles: number;
  numberOfPets: number;
  petTypes?: string | null;
  otherPetType?: string | null;
  currentLocation?: string | null;
  rcCareCaseNumber?: string | null;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  numberOfRooms: number;
  rowVersion?: string | null;
}

export interface LodgingRequest {
  id: number;
  requestId: string;
  disasterResponseId: number;
  disasterResponseName?: string | null;
  clientId?: number | null;
  clientDisplayName?: string | null;
  requestorName?: string | null;
  requestorEmail: string;
  requestDate: string;
  actionType: LodgingRequestActionType;
  status: LodgingRequestStatus;
  notes?: string | null;
  hotelId?: number | null;
  hotelName?: string | null;
  contractId?: number | null;
  numberSingleRoomsAssigned: number;
  numberDoubleRoomsAssigned: number;
  numberAdaRoomsAssigned: number;
  numberConferenceRoomsAssigned: number;
  numberOfPeople: number;
  numberOfRooms: number;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  staffRequestNumber?: string | null;
  staffRoomsNeeded: number;
  staffAdaRoomsNeeded: number;
  staffConferenceRoomsNeeded: number;
  includeOnReservationReport: boolean;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** Concurrency token: send it back with an edit so a save made from an out-of-date copy is rejected (409) rather than overwriting. */
  rowVersion?: string | null;
}

export interface CreateLodgingRequest {
  disasterResponseId: number;
  clientId?: number | null;
  requestorName?: string | null;
  requestorEmail: string;
  requestDate: string;
  notes?: string | null;
  hotelId?: number | null;
  numberOfPeople: number;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  staffRequestNumber?: string | null;
  staffRoomsNeeded: number;
  staffAdaRoomsNeeded: number;
  staffConferenceRoomsNeeded?: number;
  actionType?: LodgingRequestActionType;
  status?: LodgingRequestStatus;
  includeOnReservationReport?: boolean;
  numberOfRooms?: number;
  /** Only sent when the user edited the generated Request Id; otherwise the server generates it. */
  requestId?: string | null;
}

export interface UpdateLodgingRequest {
  /** Omit to leave the saved name alone. */
  requestorName?: string;
  requestorEmail: string;
  requestDate: string;
  status: LodgingRequestStatus;
  notes?: string | null;
  hotelId?: number | null;
  contractId?: number | null;
  numberSingleRoomsAssigned: number;
  numberDoubleRoomsAssigned: number;
  numberAdaRoomsAssigned: number;
  numberConferenceRoomsAssigned?: number;
  /** The row version of the request being edited (from the request itself). */
  rowVersion?: string | null;
  numberOfPeople: number;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  staffRoomsNeeded: number;
  staffAdaRoomsNeeded: number;
  staffConferenceRoomsNeeded?: number;
  actionType?: LodgingRequestActionType;
  clientId?: number | null;
  isStaff?: boolean;
  disasterResponseId?: number;
  staffRequestNumber?: string | null;
  includeOnReservationReport?: boolean;
  requestId?: string | null;
  numberOfRooms?: number;
}

export interface CreateCancellationOrExtension {
  /** What the user changed on the draft before saving it. */
  edits?: UpdateLodgingRequest;
  existingLodgingRequestId: number;
  actionType: 'Cancellation' | 'Extension';
  newCheckInDate?: string | null;
  newCheckOutDate?: string | null;
  roomsToCancel: number;
  adaRoomsToCancel: number;
  conferenceRoomsToCancel: number;
  notes?: string | null;
  effectiveDate?: string | null;
}

export interface ContractAmendment {
  id: number;
  contractId: number;
  sequence: number;
  amendmentId: string;
  lodgingRequestId: number;
  lodgingRequestDisplayId?: string | null;
  changeDescription: string;
  startDate: string;
  endDate: string;
  availability: ContractAvailability;
  status: ContractStatus;
  envelopeId?: string | null;
  signedDocumentPath?: string | null;
  errorMessage?: string | null;
  createdAtUtc: string;
  createdBy: string;
}

export interface CreateContractAmendment {
  lodgingRequestId?: number | null;
  actionType: 'Cancellation' | 'Extension';
  changeDescription: string;
  startDate: string;
  endDate: string;
  generateNewRequestId?: boolean;
  roomDeltaSingle: number;
  roomDeltaDouble: number;
  roomDeltaAda: number;
  roomDeltaConference: number;
  effectiveDate?: string | null;
  generatedRequestId?: string | null;
  /** The new version as edited on the unsaved contract screen. */
  edits?: UpsertContract;
}

/** An additional daily tax on a contract: a Tax Type lookup row and a flat amount per room per night. */
export interface ContractTax {
  taxTypeId: number;
  taxTypeName?: string;
  amount: number;
}

export interface Contract {
  id: number;
  hotelSignedDate?: string | null;
  redCrossSignedDate?: string | null;
  contractId: number;
  version: number;
  changeDescription?: string | null;
  disasterResponseId: number;
  hotelId: number;
  hotelName?: string | null;
  lodgingRequestCount: number;
  lodgingRequestIds: number[];
  versionRequestId?: string | null;
  originalRequestId?: string | null;
  /** VCN numbers of the staff Lodging Requests tied to this Contract. */
  staffRequestNumbers?: string[];
  availability: ContractAvailability;
  reservationType: ReservationType;
  startDate: string;
  endDate: string;
  singleRoomCount: number;
  doubleRoomCount: number;
  adaRoomCount: number;
  conferenceRoomCount: number;
  singleRoomRate: number;
  doubleRoomRate: number;
  adaRoomRate: number;
  conferenceRoomRate: number;
  cancellationPolicy: CancellationPolicy;
  paymentMethod: PaymentMethod;
  cardLastFour?: string | null;
  cardFundedAmount?: number | null;
  /** Purchase order number; only kept for Direct Bill. */
  directBillPoNumber?: string | null;
  /** The hotel's confirmation number; printed on the Reservation Report. */
  confirmationNumber?: string | null;
  dailyPetFee: number;
  oneTimePetFee: number;
  dailyParkingFee: number;
  arePetsAllowed: boolean;
  dailyTaxRate: number;
  /** Rooms the hotel donates; fills the contract template's NbrNightDonated. */
  donatedRoomsCount?: number;
  /** True: the Red Cross "will" be accountable for incidentals; false: "will not". */
  redCrossResponsibleForIncidentals?: boolean;
  /** Daily tax for one room of that type; null/absent = use dailyTaxRate (0 when none is entered). */
  singleRoomDailyTax?: number | null;
  doubleRoomDailyTax?: number | null;
  adaRoomDailyTax?: number | null;
  conferenceRoomDailyTax?: number | null;
  /** Extra daily taxes (city, state, local, ...) added to every room type's daily tax. */
  additionalTaxes?: ContractTax[];
  status: ContractStatus;
  envelopeId?: string | null;
  /** The document's last-seen signing status ("draft", "sent", "completed", ...); null when there is no document or it has not been checked yet. */
  signingStatus?: string | null;
  signingStatusCheckedAtUtc?: string | null;
  /** Concurrency token: send it back with an edit so a save made from an out-of-date copy is rejected (409) rather than overwriting. */
  rowVersion?: string | null;
  signedDocumentPath?: string | null;
  errorMessage?: string | null;
  notes?: string | null;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  amendments: ContractAmendment[];
  documents: ContractDocument[];
  links: ContractLink[];
}

export interface ReservationReportHotel {
  confirmationNumber?: string | null;
  hotelId: number;
  hotelName: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  stateCode?: string | null;
  zipCode?: string | null;
  singles: number;
  doubles: number;
  adas: number;
  confs: number;
  arrival: string;
  departure: string;
  singleRate: number;
  doubleRate: number;
  adaRate: number;
  confRate: number;
  cancellationPolicy: CancellationPolicy;
}

/** Everything the Reservation Report shows for one Contract version. */
export interface ReservationReport {
  id: number;
  contractId: number;
  version: number;
  disasterResponseId: number;
  droNumber: string;
  disasterResponseName: string;
  startDate: string;
  endDate: string;
  nights: number;
  requestIds: string[];
  hotels: ReservationReportHotel[];
  totals: { singles: number; doubles: number; adas: number; confs: number };
}

export interface ContractDocument {
  id: number;
  contractId: number;
  fileName: string;
  category: string;
  contentType: string;
  sizeBytes: number;
  createdAtUtc: string;
  createdBy: string;
  adminOnly?: boolean;
}

export interface ContractLink {
  id: number;
  contractId: number;
  name: string;
  url: string;
  createdAtUtc: string;
  createdBy: string;
  adminOnly?: boolean;
}

export type UpsertContract = Omit<
  Contract,
  'id' | 'contractId' | 'version' | 'changeDescription' | 'hotelName' | 'lodgingRequestCount' | 'lodgingRequestIds' | 'versionRequestId' | 'staffRequestNumbers' | 'availability' | 'status' | 'envelopeId' | 'signingStatus' | 'signingStatusCheckedAtUtc' | 'signedDocumentPath' | 'errorMessage' |
  'createdAtUtc' | 'createdBy' | 'modifiedAtUtc' | 'modifiedBy' | 'amendments' | 'documents' | 'links' | 'hotelSignedDate' | 'redCrossSignedDate'
>;

export interface AppSetting {
  id: number;
  key: string;
  value: string;
  description: string | null;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** Secret values (passwords, tokens) come back masked and are write-only. */
  isSecret?: boolean;
  /** Friendly name shown on the Settings page; falls back to `key`. */
  displayName?: string;
}

export interface TestDataAction {
  key: string;
  name: string;
  description: string;
  requiresCount: boolean;
}

export interface TestDataResult {
  message: string;
}

export interface AuditLogEntry {
  id: number;
  entityName: string;
  entityId: number;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  changeType: string;
  changedBy: string;
  changedAtUtc: string;
}

/** The counts behind the Home tiles, computed by the API (`GET /api/home/figures`). */
export interface HomeFigures {
  activeDisasterOperations: number;
  activeContracts: number;
  inactiveContracts: number;
  activeStaffRooms: number;
  inactiveStaffRooms: number;
  newLodgingRequests: number;
  housedClients: number;
  hotels: number;
}

export type LookupCategory =
  | 'PetType' | 'PaymentMethod' | 'CancellationPolicy' | 'ReservationType' | 'RequestType' | 'LodgingRequestStatus' | 'State' | 'TaxType';

export interface LookupValue {
  id: number;
  category: LookupCategory;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** The app's logic depends on this value: it can be renamed but not hidden. */
  isRequired?: boolean;
  /** Payment methods only: a contract paid this way records card details. */
  isCard?: boolean;
  /** Payment methods only: a contract paid this way records a PO number or other details. */
  requiresDescription?: boolean;
}

export interface UpsertLookupValue {
  category: LookupCategory;
  code?: string | null;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** Payment methods only; leave out to keep the saved value. */
  isCard?: boolean;
  requiresDescription?: boolean;
}

/** One change to a Client's room number, from the audit log (the initial assignment has no oldValue). */
export interface RoomNumberHistoryEntry {
  id: number;
  oldValue?: string | null;
  newValue?: string | null;
  changeType: string;
  changedBy: string;
  changedAtUtc: string;
}

/** A template contract documents are created from. `id` is the app's own; `templateId` is the signing tool's. */
export interface ContractTemplate {
  id: number;
  provider: string;
  templateId: string;
  templateName: string;
  description: string | null;
  usedFor: string;
  fieldMappings: { field: string; value: string }[];
}

export type UpsertContractTemplate = Omit<ContractTemplate, 'id'>;

/** The templates a contract's document can be created from. `suggestedId` is null when none fits, or several do. */
export interface ContractTemplateOptions {
  provider: string;
  usedFor: string;
  suggestedId: number | null;
  templates: ContractTemplate[];
}

/** A signing tool and what it still needs before it can create documents. */
export interface SigningProviderStatus {
  name: string;
  active: boolean;
  ready: boolean;
  missing: string[];
}

/** A template in the signing tool's own account. */
export interface SigningTemplateItem {
  id: string;
  name: string;
}

/** A field or variable on a template; `appValue` is the app value that fills it by name. */
export interface SigningTemplateField {
  name: string;
  type: string;
  role: string | null;
  fillable: boolean;
  hasDefault: boolean;
  options: string[] | null;
  appValue: string | null;
}

/** An app value a template field can be mapped to. */
export interface SigningValue {
  name: string;
  label: string;
  group: string;
}

/** A document held by the signing tool (PandaDoc or DocuSign); `url` opens it in the tool's own web app. */
export interface SigningDocument {
  id: string;
  name: string;
  status: string;
  url: string;
  /** Why the document may be missing its signer or filled fields (e.g. hotel has no contact email, unmatched template tokens). */
  warnings?: string[] | null;
}

/** An embedded report (e.g. Power BI) admins publish into the app. */
export interface Report {
  id: number;
  displayName: string;
  embedUrl: string;
  /** Key into the web app's report icon list. */
  icon: string;
  /** Only admins can see or open the report. */
  adminOnly: boolean;
  showOnHome: boolean;
  showInNav: boolean;
  sortOrder: number;
  /** Key of a screen built into the app that this report opens (see BUILT_IN_REPORTS); null for a plain embedded report. */
  builtInReport?: string | null;
  /** Built-in report with an embed URL: whether its screen shows the Power BI button. */
  showPowerBiButton?: boolean;
}

/** `embedUrl` may be a plain https URL or the full iframe embed code (the server extracts the src); it may be blank only when `builtInReport` is set. */
export interface UpsertReport {
  displayName: string;
  embedUrl: string;
  icon: string;
  adminOnly: boolean;
  showOnHome: boolean;
  showInNav: boolean;
  builtInReport?: string | null;
  showPowerBiButton?: boolean;
}

export type ImportOutcome =
  | 'Imported'
  | 'Ignored'
  | 'DrNotFound'
  | 'DrNotOpen'
  | 'ImportNotEnabled'
  | 'OriginalNotFound'
  | 'Duplicate'
  | 'Rejected';

/** One email read from the import mailbox and what was done with it. */
export interface ImportLogEntry {
  id: number;
  processedAtUtc: string;
  receivedAtUtc: string;
  subject: string;
  fromAddress: string;
  outcome: ImportOutcome;
  message: string;
  disasterResponseId: number | null;
  disasterResponse: string | null;
  requestId: string | null;
}
