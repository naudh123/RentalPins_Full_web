export interface SearchAlert {
  id: string;
  userId: string;
  savedSearchId: string;
  savedSearchName: string;
  listingId: string;
  listingTitle: string;
  listingPrice: number;
  listingImageUrl: string;
  read: boolean;
  createdAtMs: number;
}
