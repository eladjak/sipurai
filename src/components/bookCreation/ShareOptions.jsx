import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Copy, Facebook, Instagram, Mail, MessageCircle, Twitter } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";
import { BookControlButton } from "@/components/bookControls/BookControls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { Book } from "@/entities/Book";
import { Community } from "@/entities/Community";
import { unshareBook } from "@/lib/ownerApi";
import { isNewShell } from "@/lib/flags";
import { createPageUrl } from "@/utils";
import { getParentalControls, isPinSet, verifyParentalPin } from "@/utils/content-moderation";
import { publishBookShare, readOwnerSharingState, readOwnerVisibility } from "./bookSharing";

export default function ShareOptions({ book, bookId }) {
  return <BookSharing key={JSON.stringify([book?.created_by, bookId])} book={book} bookId={bookId} />;
}

function BookSharing({ book, bookId }) {
  const { t, isRTL } = useI18n();
  const { toast } = useToast();
  const fieldId = useId();
  const [coverFailed, setCoverFailed] = useState(false);
  const [visibility, setVisibility] = useState(null);
  const [readFailed, setReadFailed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [listingReadFailed, setListingReadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [publicAck, setPublicAck] = useState(false);
  const [pin, setPin] = useState("");
  const [notice, setNotice] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);
  const [cleanupRequired, setCleanupRequired] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  const heading = useRef(null);
  const readVersion = useRef(0);
  const ownerId = book?.id === bookId ? book?.created_by : null;
  const controls = getParentalControls();
  const isShared = visibility === true;
  const url = isShared && !busy && !checking
    ? `${window.location.origin}${createPageUrl("BookView")}?id=${encodeURIComponent(bookId)}`
    : null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refreshSharing = useCallback(async ({ conceal = true } = {}) => {
    if (pending.current || !mounted.current) return false;
    const version = ++readVersion.current;
    if (conceal) {
      setChecking(true);
      setCopyFailed(false);
    }
    const state = await readOwnerSharingState({ Book, Community, bookId, ownerId });
    if (!mounted.current || version !== readVersion.current) return false;
    setVisibility(state.visibility);
    if (state.visibility !== true) setCopyFailed(false);
    setReadFailed(state.visibility === null);
    setListingReadFailed(state.listingReadFailed);
    if (state.visibility !== null && !state.listingReadFailed) {
      setCleanupRequired(state.cleanupRequired);
    }
    setChecking(false);
    return state.visibility === true;
  }, [bookId, ownerId]);

  useEffect(() => {
    void refreshSharing();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshSharing();
    };
    const refreshOnFocus = () => void refreshSharing();
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      readVersion.current += 1;
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshSharing]);

  const handlePublish = async () => {
    if (pending.current || checking || listingReadFailed || cleanupRequired || visibility !== false || !ownerId || !publicAck
      || !showLinkForm) return;
    if (!getParentalControls().allowCommunitySharing) {
      setNotice("sharing.publicationDisabled");
      return;
    }

    pending.current = true;
    setBusy(true);
    setNotice("");
    try {
      const needsPin = getParentalControls().requireApprovalBeforePublish;
      const pinVerified = needsPin && isPinSet() && pin && await verifyParentalPin(pin) === true;
      if (!mounted.current) return;
      setPin("");
      const currentControls = getParentalControls();
      if (!currentControls.allowCommunitySharing) {
        setNotice("sharing.publicationDisabled");
        return;
      }
      if (currentControls.requireApprovalBeforePublish && !pinVerified) {
        setNotice("sharing.pinRequired");
        return;
      }

      const result = await publishBookShare({
        Book, Community, bookId, ownerId, post: undefined,
        isCurrent: () => {
          const latestControls = getParentalControls();
          return mounted.current && latestControls.allowCommunitySharing
            && (!latestControls.requireApprovalBeforePublish || pinVerified);
        }
      });
      if (!mounted.current) return;
      setVisibility(result.visibility);
      setReadFailed(result.visibility === null);
      setListingReadFailed(result.listingReadFailed === true);
      if (result.cleanupRequired) setCleanupRequired(true);
      if (result.error) {
        setNotice(result.error);
        return;
      }

      setNotice("sharing.linkReady");
      setPublicAck(false);
      setShowLinkForm(false);
      setPin("");
    } catch {
      if (mounted.current) setNotice("sharing.shareErrorDesc");
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const stopSharing = async (id) => {
    if (pending.current) throw new Error("Share operation in progress");
    pending.current = true;
    readVersion.current += 1;
    setChecking(false);
    setBusy(true);
    setCopyFailed(false);
    try {
      return await unshareBook(id);
    } catch (error) {
      const value = await readOwnerVisibility(Book, id, ownerId);
      if (mounted.current) {
        setVisibility(value);
        setReadFailed(value === null);
        setCleanupRequired(true);
        setNotice(value === false ? "sharing.cleanupPending" : "");
      }
      throw error;
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const copy = async (instagram = false) => {
    if (!url || pending.current) return;
    if (!await refreshSharing({ conceal: false })) return;
    const version = readVersion.current;
    const text = instagram ? `${t("sharing.socialShareText")} ${book?.title ?? ""}\n${url}` : url;
    try {
      await navigator.clipboard.writeText(text);
      if (!mounted.current || pending.current || version !== readVersion.current) return;
      setCopyFailed(false);
      toast({ title: instagram ? t("sharing.copiedForInstagram") : t("sharing.linkCopied") });
    } catch {
      if (mounted.current && !pending.current && version === readVersion.current) setCopyFailed(true);
    }
  };

  const socialText = `${t("sharing.socialShareText")} ${book?.title ?? ""}`;
  const socialLinks = url ? [
    { label: t("sharing.shareWhatsApp"), Icon: MessageCircle, href: `https://wa.me/?text=${encodeURIComponent(`${socialText}\n${url}`)}` },
    { label: t("sharing.shareFacebook"), Icon: Facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { label: t("sharing.shareTwitter"), Icon: Twitter, href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(socialText)}&url=${encodeURIComponent(url)}` }
  ] : [];
  const noticeLabel = {
    "sharing.cleanupPending": t("sharing.cleanupPending"),
    "sharing.linkReady": t("sharing.linkReady"),
    "sharing.listingCheckFailed": t("sharing.listingCheckFailed"),
    "sharing.pinRequired": t("sharing.pinRequired"),
    "sharing.publicationDisabled": t("sharing.publicationDisabled"),
    "sharing.shareErrorDesc": t("sharing.shareErrorDesc"),
    "sharing.visibilityUnavailable": t("sharing.visibilityUnavailable"),
  }[notice];

  const toggleLinkForm = (open) => {
    setShowLinkForm(open);
    setPublicAck(false);
    setPin("");
    setNotice("");
  };

  return (
    <div className="grid min-w-0 gap-5" dir={isRTL ? "rtl" : "ltr"}>
      <Card className="min-w-0">
        <CardHeader className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 space-y-0 rounded-t-xl border-b border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-amber-50">
          <img
            src={book?.cover_image && !coverFailed ? book.cover_image : "/icons/storybook-192.png"}
            onError={book?.cover_image && !coverFailed ? () => setCoverFailed(true) : undefined}
            alt=""
            className="size-16 rounded-xl border border-white bg-indigo-950 object-cover shadow-sm sm:size-20"
          />
          <div className="min-w-0 space-y-2">
            <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold leading-tight [overflow-wrap:anywhere]">
              {book?.title || t("bookControls.untitled")}
            </h2>
            <CardDescription role="status">
              {checking ? t("sharing.checkingVisibility")
                : readFailed ? t("sharing.visibilityUnavailable")
                : isShared ? t("sharing.publicStatus") : t("sharing.privateStatus")}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 pt-5">
          {listingReadFailed && !checking && <p role="status">{t("sharing.listingCheckFailed")}</p>}
          {(readFailed || listingReadFailed) && (
            <Button type="button" variant="outline" className="min-h-11 justify-self-start" disabled={checking || busy}
              onClick={() => void refreshSharing()}>
              {t("sharing.checkAgain")}
            </Button>
          )}
          {visibility !== null && !controls.allowCommunitySharing && (
            <div className="grid gap-2 justify-items-start">
              <p>{t("sharing.publicationDisabled")}</p>
              <a
                href={`${isNewShell() ? "/parents/settings" : createPageUrl("Settings")}?tab=parental`}
                className="inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 underline underline-offset-4 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {t("sharing.openParentalControls")}
              </a>
            </div>
          )}
          {!isShared && !checking && !listingReadFailed && visibility !== null && controls.allowCommunitySharing && !cleanupRequired && (
            <Button type="button" className="min-h-11 justify-self-start" disabled={busy} aria-expanded={showLinkForm} onClick={() => toggleLinkForm(!showLinkForm)}>
              {t("sharing.enablePublicLink")}
            </Button>
          )}
          {showLinkForm && !checking && !listingReadFailed && visibility === false && controls.allowCommunitySharing && !cleanupRequired && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void handlePublish(); }}>
              <fieldset className="grid min-w-0 gap-4" disabled={busy}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-purple-700" checked={publicAck}
                    onChange={(e) => setPublicAck(e.target.checked)} />
                  <span>{t("sharing.linkAck")}</span>
                </label>
                {controls.requireApprovalBeforePublish && (
                  <div className="grid gap-2">
                    <Label htmlFor={`${fieldId}-pin`}>{t("sharing.parentalApprovalRequired")}</Label>
                    <Input id={`${fieldId}-pin`} className="min-h-11" dir="ltr" inputMode="numeric" type="password"
                      autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="min-h-11" disabled={!publicAck}>
                    {busy ? t("sharing.sharing") : t("sharing.confirmPublicLink")}
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => toggleLinkForm(false)}>
                    {t("bookControls.cancel")}
                  </Button>
                </div>
              </fieldset>
            </form>
          )}
          <p role="status" className="text-sm">
            {cleanupRequired && visibility === false ? t("sharing.cleanupPending")
              : noticeLabel}
          </p>
          {(isShared || cleanupRequired) && (
            <BookControlButton kind="unshare" book={{ ...book, id: bookId }} onAction={stopSharing} successFocus={heading} onChanged={() => {
              setVisibility(false);
              setReadFailed(false);
              setListingReadFailed(false);
              setCleanupRequired(false);
              toggleLinkForm(false);
              setInviteEmail("");
              setInviteMessage("");
            }} />
          )}
        </CardContent>
      </Card>

      {url && <>
        <Card className="min-w-0">
          <CardHeader><CardTitle>{t("sharing.shareLinkTitle")}</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <p id={`${fieldId}-copy-status`} role="status" className="text-sm">
              {copyFailed && t("sharing.manualCopy")}
            </p>
            {copyFailed && <div className="grid min-w-0 gap-2">
              <Label htmlFor={`${fieldId}-link`}>{t("sharing.publicLinkLabel")}</Label>
              <Input id={`${fieldId}-link`} dir="ltr" value={url} readOnly className="min-h-11"
                aria-describedby={`${fieldId}-copy-status`} />
            </div>}
            <Button type="button" variant="outline" className="min-h-11 justify-self-start gap-2" onClick={() => copy()}>
              <Copy aria-hidden="true" className="size-4" /> {t("sharing.copyShareLink")}
            </Button>
            <div className="flex flex-wrap gap-2">
              {socialLinks.map(({ label, Icon, href }) => (
                <Button type="button" key={label} variant="outline" size="icon" className="size-11"
                  aria-label={label} onClick={async () => {
                    if (await refreshSharing({ conceal: false })) window.location.assign(href);
                  }}>
                  <Icon aria-hidden="true" className="size-5" />
                </Button>
              ))}
              <Button type="button" variant="outline" size="icon" className="size-11"
                aria-label={t("sharing.copyInstagram")} onClick={() => copy(true)}>
                <Instagram aria-hidden="true" className="size-5" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader><CardTitle>{t("sharing.emailDraft")}</CardTitle></CardHeader>
          <CardContent>
            <form className="grid gap-4" onSubmit={async (e) => {
              e.preventDefault();
              if (!await refreshSharing({ conceal: false })) return;
              const subject = encodeURIComponent(`${t("sharing.inviteSubject")} ${book?.title || t("sharing.aChildrensBook")}`);
              const body = encodeURIComponent(`${inviteMessage ? inviteMessage + '\n\n' : ''}${t("sharing.readBookHere")}\n${url}`);
              window.location.href = `mailto:${encodeURIComponent(inviteEmail).replace("%40", "@")}?subject=${subject}&body=${body}`;
            }}>
              <div className="grid gap-2">
                <Label htmlFor={`${fieldId}-email`}>{t("sharing.emailLabel")}</Label>
                <Input id={`${fieldId}-email`} className="min-h-11" dir="ltr" type="email"
                  value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${fieldId}-message`}>{t("sharing.personalMessage")}</Label>
                <Textarea id={`${fieldId}-message`} className="min-h-24" value={inviteMessage}
                  placeholder={t("sharing.personalMessagePlaceholder")} onChange={(e) => setInviteMessage(e.target.value)} />
              </div>
              <Button type="submit" className="min-h-11 justify-self-start gap-2">
                <Mail aria-hidden="true" className="size-4" /> {t("sharing.emailDraft")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </>}
    </div>
  );
}
