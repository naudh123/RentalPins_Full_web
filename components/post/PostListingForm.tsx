"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  collection,
  addDoc,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import ListingPhotosField, {
  type ListingPhotoSlot,
} from "@/components/post/ListingPhotosField";
import LocationPicker, { type PickedLocation } from "@/components/post/LocationPicker";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  MAIN_CATEGORIES,
  PRICE_UNITS,
  getSubCategories,
  isResidentialProperty,
  BHK_OPTIONS,
  FURNISHING_OPTIONS,
  TENANT_PREFERENCE_OPTIONS,
} from "@/lib/categories";
import { parseListingAttributes } from "@/lib/listing-attributes";
import { getClientDb } from "@/lib/firebase-client";
import {
  buildFetchToken,
  buildPosition,
  createSearchableTitle,
  extractSearchKeywords,
  generateRankingKey,
} from "@/lib/listing-publish";
import { appPath } from "@/lib/config";
import { parsePostDraftListing } from "@/lib/draft-listing";
import { uploadListingImages } from "@/lib/storage-upload";
import { trackEvent } from "@/lib/ga4";

const POST_FLOW_VERSION = "2026-05-post-flow-v1";
const POST_FLOW_BATCH = 82;
const POST_DATA_SOURCE = "client_live";

interface Props {
  listingId?: string | null;
}

export default function PostListingForm({ listingId = null }: Props) {
  const router = useRouter();
  const { user, profile, canPostListing, needsPhoneLink } = useAuth();
  const isEditMode = Boolean(listingId);

  const [mainCategory, setMainCategory] = useState("Property");
  const subCategories = useMemo(
    () => getSubCategories(mainCategory),
    [mainCategory]
  );
  const [subCategory, setSubCategory] = useState("Room");
  const [bhk, setBhk] = useState("");
  const [furnishing, setFurnishing] = useState("");
  const [tenantPreference, setTenantPreference] = useState("");
  const [areaSqft, setAreaSqft] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const isResidential = isResidentialProperty(mainCategory, subCategory);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [priceUnit, setPriceUnit] = useState("per month");
  const [location, setLocation] = useState<PickedLocation | null>(null);
  const [photoSlots, setPhotoSlots] = useState<ListingPhotoSlot[]>([]);
  const [draftLoadStatus, setDraftLoadStatus] = useState<
    "idle" | "loading" | "ready" | "missing" | "forbidden" | "live"
  >(listingId ? "loading" : "idle");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Synchronous re-entrancy guard: prevents a double-click from kicking off a
  // second submit before `busy` state has propagated (avoids duplicate writes).
  const submittingRef = useRef(false);
  const [progress, setProgress] = useState("");

  function postFlowMeta() {
    return {
      post_flow_version: POST_FLOW_VERSION,
      post_flow_batch: POST_FLOW_BATCH,
      post_data_source: POST_DATA_SOURCE,
    };
  }

  useEffect(() => {
    if (!canPostListing) return;
    if (isEditMode && draftLoadStatus !== "ready") return;
    trackEvent("post_listing_form_viewed", {
      mode: isEditMode ? "edit" : "create",
      ...(listingId ? { listing_id: listingId } : {}),
      ...postFlowMeta(),
    });
  }, [canPostListing, draftLoadStatus, isEditMode, listingId]);

  function failValidation(reason: string, message: string) {
    setError(message);
    trackEvent("post_listing_validation_failed", {
      reason,
      mode: isEditMode ? "edit" : "create",
      ...(listingId ? { listing_id: listingId } : {}),
      ...postFlowMeta(),
    });
  }

  useEffect(() => {
    if (!listingId || !user) return;

    let cancelled = false;
    setDraftLoadStatus("loading");

    void (async () => {
      try {
        const snap = await getDoc(doc(getClientDb(), "listings", listingId));
        if (cancelled) return;

        if (!snap.exists()) {
          setDraftLoadStatus("missing");
          return;
        }

        const draft = parsePostDraftListing(snap.id, snap.data());
        if (!draft) {
          setDraftLoadStatus("missing");
          return;
        }
        if (draft.ownerUid !== user.uid) {
          setDraftLoadStatus("forbidden");
          return;
        }
        if (draft.isActive) {
          setDraftLoadStatus("live");
          return;
        }

        setMainCategory(draft.category);
        setSubCategory(draft.subCategory);
        const attrs = parseListingAttributes(snap.data());
        setBhk(attrs?.bhk ?? "");
        setFurnishing(attrs?.furnishing ?? "");
        setTenantPreference(attrs?.tenantPreference ?? "");
        setAreaSqft(attrs?.areaSqft != null ? String(attrs.areaSqft) : "");
        setBathrooms(attrs?.bathrooms != null ? String(attrs.bathrooms) : "");
        setTitle(draft.title);
        setDescription(draft.description);
        setPrice(String(draft.price || ""));
        setPriceUnit(draft.priceUnit);
        setLocation({
          lat: draft.lat,
          lng: draft.lng,
          label: draft.locationName || `${draft.lat.toFixed(4)}, ${draft.lng.toFixed(4)}`,
        });
        const fullList = draft.imageUrls.length
          ? draft.imageUrls
          : draft.imageUrl
            ? [draft.imageUrl]
            : [];
        const thumbList = draft.imageThumbnails.length
          ? draft.imageThumbnails
          : fullList;
        const iconList = draft.imageIcons.length ? draft.imageIcons : fullList;

        setPhotoSlots(
          fullList.map((full, i) => ({
            id: `saved_${i}_${full.slice(-12)}`,
            kind: "saved" as const,
            full,
            thumbnail: thumbList[i] || full,
            icon: iconList[i] || full,
          }))
        );
        setDraftLoadStatus("ready");
      } catch {
        if (!cancelled) {
          setError("Could not load this draft.");
          setDraftLoadStatus("missing");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [listingId, user]);

  if (needsPhoneLink) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <h1 className="font-serif text-2xl">Verify your phone</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Posting requires a verified mobile number on your account.
        </p>
        <Link
          href={appPath("/auth/login?link=1&next=/post")}
          className="mt-6 inline-block rounded-full bg-[var(--accent)] px-6 py-3 font-medium text-[var(--accent-fg)]"
        >
          Verify phone
        </Link>
      </div>
    );
  }

  if (draftLoadStatus === "loading") {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center text-[var(--muted)]">
        Loading draft…
      </div>
    );
  }

  if (draftLoadStatus === "missing") {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <h1 className="font-serif text-2xl">Draft not found</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">It may have been removed.</p>
        <Link href={appPath("/post")} className="mt-6 inline-block text-[var(--accent)]">
          Create new listing
        </Link>
      </div>
    );
  }

  if (draftLoadStatus === "forbidden") {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <h1 className="font-serif text-2xl">Access denied</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">You can only edit your own drafts.</p>
        <Link href={appPath("/profile")} className="mt-6 inline-block text-[var(--accent)]">
          My listings
        </Link>
      </div>
    );
  }

  if (draftLoadStatus === "live") {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <h1 className="font-serif text-2xl">Listing is live</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Active listings cannot be edited here yet.
        </p>
        <Link
          href={appPath(`/listings/${listingId}`)}
          className="mt-6 inline-block text-[var(--accent)]"
        >
          View listing
        </Link>
      </div>
    );
  }

  if (!canPostListing) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <p className="text-[var(--muted)]">Sign in to post a listing.</p>
        <Link href={appPath("/auth/login?next=/post")} className="mt-4 text-[var(--accent)]">
          Sign in
        </Link>
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;
    if (submittingRef.current || busy) return;

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (trimmedTitle.length < 10) {
      failValidation("title_too_short", "Title must be at least 10 characters.");
      return;
    }
    if (trimmedTitle.length > 80) {
      failValidation("title_too_long", "Title must be 80 characters or fewer.");
      return;
    }
    if (trimmedDesc.length < 30) {
      failValidation("description_too_short", "Description must be at least 30 characters.");
      return;
    }
    if (!price || parseFloat(price) <= 0) {
      failValidation("invalid_price", "Enter a valid price.");
      return;
    }
    if (!location) {
      failValidation("missing_location", "Pick a location on the map.");
      return;
    }
    if (!photoSlots.length) {
      failValidation("missing_photos", "Add at least one photo.");
      return;
    }
    if (isResidential && !bhk) {
      failValidation("missing_bhk", "Select the BHK configuration.");
      return;
    }
    if (isResidential && !furnishing) {
      failValidation("missing_furnishing", "Select the furnishing status.");
      return;
    }

    setError("");
    submittingRef.current = true;
    setBusy(true);

    try {
      const searchableTitle = createSearchableTitle(trimmedTitle);
      const ownerPhone = profile.phone || user.phoneNumber || "";
      const db = getClientDb();

      const savedCount = photoSlots.filter((s) => s.kind === "saved").length;
      const newFiles = photoSlots
        .filter((s): s is Extract<ListingPhotoSlot, { kind: "new" }> => s.kind === "new")
        .map((s) => s.file);

      let uploadedNew: Awaited<ReturnType<typeof uploadListingImages>> = [];
      if (newFiles.length) {
        setProgress("Uploading photos…");
        uploadedNew = await uploadListingImages(
          user.uid,
          newFiles,
          savedCount,
          (fileIndex, pct) =>
            setProgress(
              `Uploading photo ${savedCount + fileIndex + 1} of ${photoSlots.length}… ${pct}%`
            )
        );
      }

      const imageUrls: string[] = [];
      const imageThumbnails: string[] = [];
      const imageIcons: string[] = [];
      const imagesFull: string[] = [];
      let newIdx = 0;

      for (const slot of photoSlots) {
        if (slot.kind === "saved") {
          imageUrls.push(slot.full);
          imageThumbnails.push(slot.thumbnail);
          imageIcons.push(slot.icon);
          imagesFull.push(slot.full);
        } else {
          const urls = uploadedNew[newIdx++];
          imageUrls.push(urls.full);
          imageThumbnails.push(urls.thumbnail);
          imageIcons.push(urls.icon);
          imagesFull.push(urls.full);
        }
      }

      // Structured attributes (residential property only). Empty map clears any
      // stale attributes when a draft is re-categorised away from property.
      const attributes: Record<string, string | number> = {};
      const attrKeywords: string[] = [];
      if (isResidential) {
        if (bhk) {
          attributes.bhk = bhk;
          const digits = bhk.replace(/\D/g, "");
          if (digits) attrKeywords.push(`${digits}bhk`, `${digits} bhk`);
          attrKeywords.push(bhk.toLowerCase());
        }
        if (furnishing) {
          attributes.furnishing = furnishing;
          attrKeywords.push(furnishing.toLowerCase());
        }
        if (tenantPreference) attributes.tenantPreference = tenantPreference;
        const areaNum = parseFloat(areaSqft);
        if (Number.isFinite(areaNum) && areaNum > 0) attributes.areaSqft = areaNum;
        const bathNum = parseInt(bathrooms, 10);
        if (Number.isFinite(bathNum) && bathNum > 0) attributes.bathrooms = bathNum;
      }

      const fields = {
        title: trimmedTitle,
        description: trimmedDesc,
        originalTitle: trimmedTitle,
        originalDescription: trimmedDesc,
        price: parseFloat(price),
        priceUnit,
        category: mainCategory,
        subCategory,
        attributes,
        imageUrls,
        imageIcons,
        imageThumbnails,
        imagesFull,
        searchableTitle,
        searchKeywords: Array.from(
          new Set([...extractSearchKeywords(searchableTitle), ...attrKeywords])
        ),
        position: buildPosition(location.lat, location.lng),
        locationName: location.label,
        fetchToken: buildFetchToken(location.lat, location.lng, mainCategory),
        updatedAt: serverTimestamp(),
      };

      if (isEditMode && listingId) {
        setProgress("Saving changes…");
        await updateDoc(doc(db, "listings", listingId), fields);
        trackEvent("listing_draft_updated", {
          listing_id: listingId,
          ...postFlowMeta(),
        });
        router.push(appPath(`/post/activate?listingId=${listingId}`));
      } else {
        setProgress("Saving draft…");
        const ref = await addDoc(collection(db, "listings"), {
          ...fields,
          ownerUid: user.uid,
          ownerPhone,
          iso: profile.homeIso,
          homeIso: profile.homeIso,
          billingCurrency: profile.billingCurrency,
          rankingKey: generateRankingKey(),
          isActive: false,
          createdAt: serverTimestamp(),
          appType: "web",
        });
        trackEvent("listing_draft_created", {
          listing_id: ref.id,
          ...postFlowMeta(),
        });
        router.push(appPath(`/post/activate?listingId=${ref.id}`));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save listing");
    } finally {
      submittingRef.current = false;
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8 pb-24 md:pb-8">
      <p className="rp-badge">List on the map</p>
      <h1 className="mt-2 font-serif text-3xl text-[var(--brand-navy)]">
        {isEditMode ? "Edit draft" : "Post a listing"}
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {isEditMode
          ? "Update your draft, then continue to activation and payment."
          : "Step 1: save draft · Step 2: choose plan & pay to go live (same as the app)."}
      </p>

      <form onSubmit={onSubmit} className="rp-card mt-6 space-y-5 p-5 sm:p-6">
        <div>
          <label className="rp-label">Category</label>
          <select
            value={mainCategory}
            onChange={(e) => {
              setMainCategory(e.target.value);
              setSubCategory(getSubCategories(e.target.value)[0] ?? "Others");
            }}
            className="rp-input"
          >
            {MAIN_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="rp-label">Subcategory</label>
          <select
            value={subCategory}
            onChange={(e) => setSubCategory(e.target.value)}
            className="rp-input"
          >
            {subCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {isResidential && (
          <div className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg)]/40 p-4">
            <p className="text-xs font-medium text-[var(--brand-navy)]">
              Property details{" "}
              <span className="font-normal text-[var(--muted)]">
                — better details rank higher and convert more
              </span>
            </p>
            <div>
              <label className="rp-label">
                BHK <span className="text-[var(--accent)]">*</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {BHK_OPTIONS.map((opt) => {
                  const active = bhk === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setBhk(active ? "" : opt)}
                      className={`rp-chip px-3 py-1.5 text-xs ${active ? "rp-chip-active" : ""}`}
                      aria-pressed={active}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="rp-label">
                  Furnishing <span className="text-[var(--accent)]">*</span>
                </label>
                <select
                  value={furnishing}
                  onChange={(e) => setFurnishing(e.target.value)}
                  className="rp-input"
                >
                  <option value="">Select…</option>
                  {FURNISHING_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="rp-label">Tenant preference</label>
                <select
                  value={tenantPreference}
                  onChange={(e) => setTenantPreference(e.target.value)}
                  className="rp-input"
                >
                  <option value="">Any</option>
                  {TENANT_PREFERENCE_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="rp-label">Area (sq ft)</label>
                <input
                  type="number"
                  min={0}
                  placeholder="e.g. 950"
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  className="rp-input"
                />
              </div>
              <div>
                <label className="rp-label">Bathrooms</label>
                <input
                  type="number"
                  min={0}
                  placeholder="e.g. 2"
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className="rp-input"
                />
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="rp-label mb-0">Title</label>
            <span
              className={`text-xs ${
                title.trim().length >= 10
                  ? "text-[var(--muted)]"
                  : "text-amber-600"
              }`}
            >
              {title.trim().length}/80 · min 10
            </span>
          </div>
          <input
            placeholder="e.g. Furnished 2BHK near Sector 17"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            minLength={10}
            maxLength={80}
            className="rp-input mt-1"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="rp-label mb-0">Description</label>
            <span
              className={`text-xs ${
                description.trim().length >= 30
                  ? "text-[var(--muted)]"
                  : "text-amber-600"
              }`}
            >
              {description.trim().length} chars · min 30
            </span>
          </div>
          <textarea
            placeholder="Describe what's included, rules, availability…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            minLength={30}
            rows={4}
            className="rp-input mt-1 min-h-[120px] resize-y"
          />
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label className="rp-label">Price</label>
            <input
              type="number"
              placeholder="Amount"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
              min={1}
              className="rp-input"
            />
          </div>
          <div className="w-36">
            <label className="rp-label">Unit</label>
            <select
              value={priceUnit}
              onChange={(e) => setPriceUnit(e.target.value)}
              className="rp-input !px-2 text-sm"
            >
            {PRICE_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          </div>
        </div>

        <div>
          <label className="rp-label">Location on map</label>
          <LocationPicker value={location} onChange={setLocation} />
        </div>

        <div>
          <label className="rp-label">Photos</label>
          <div className="mt-1">
            <ListingPhotosField
              slots={photoSlots}
              onChange={setPhotoSlots}
              disabled={busy}
            />
          </div>
        </div>

        <button type="submit" disabled={busy} className="rp-btn rp-btn-primary w-full py-3.5">
          {busy
            ? progress || "Saving…"
            : isEditMode
              ? "Save changes & continue →"
              : "Save draft & continue →"}
        </button>

        {isEditMode && listingId && (
          <Link
            href={appPath(`/post/activate?listingId=${listingId}`)}
            className="block text-center text-sm text-[var(--muted)] hover:text-[var(--accent)]"
          >
            Skip to activation →
          </Link>
        )}
      </form>

      {error && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
