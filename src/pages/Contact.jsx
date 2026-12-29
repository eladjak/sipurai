import { useState, useEffect } from 'react';
import { useI18n } from '@/components/i18n/i18nProvider';
import { updateMeta, resetMeta } from '@/lib/seo';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail, MessageSquare, Send, CheckCircle, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import '@/styles/sp-tokens.css';
import '@/styles/sp-fonts.css';

const SUPPORT_EMAIL = 'support@sipurai.ai';

export default function Contact() {
  const { t, isRTL } = useI18n();
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const title = t('contact.meta.title') || (isRTL ? 'צור קשר · Sipurai' : 'Contact — Sipurai');
    const description = t('contact.meta.description') || (isRTL ? 'יצירת קשר עם צוות סיפוראי לתמיכה, משוב ושאלות.' : 'Contact the Sipurai team for support, feedback, or questions.');
    updateMeta({ title, description });
    return () => resetMeta();
  }, [t, isRTL]);

  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // `errors` is only ever populated by a submit attempt — the form must not
  // scold anyone for a field they have not finished typing yet.
  const [errors, setErrors] = useState({});

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    // Clear this field's error as soon as the user starts correcting it.
    setErrors(prev => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // Deliberately permissive: a contact form has no business rejecting an
  // address that is merely unusual. It only catches "this cannot be an email".
  const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = t('contact.errors.name');
    if (!form.email.trim() || !looksLikeEmail(form.email)) next.email = t('contact.errors.email');
    if (!form.subject) next.subject = t('contact.errors.subject');
    if (!form.message.trim()) next.message = t('contact.errors.message');
    return next;
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // Move focus to the first invalid control, in DOM order. Without this a
      // keyboard or screen-reader user gets no signal at all that submit failed.
      const first = ['name', 'email', 'subject', 'message'].find(f => found[f]);
      requestAnimationFrame(() => {
        const el = first === 'subject'
          ? document.getElementById('contact-subject')
          : document.getElementById(`contact-${first}`);
        el?.focus();
      });
      return;
    }

    setSubmitting(true);

    // Build a mailto link as the fallback submission mechanism
    const subjectLabel = t(`contact.subjects.${form.subject}`) || form.subject;
    const body = `Name: ${form.name}\nEmail: ${form.email}\nSubject: ${subjectLabel}\n\n${form.message}`;
    const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[Sipurai] ${subjectLabel}`)}&body=${encodeURIComponent(body)}`;

    // Open mailto — this launches the user's email client
    window.open(mailtoUrl, '_blank');

    // Show confirmation that mailto was opened (not that email was sent)
    setSubmitting(false);
    setSubmitted(true);
  };

  const handleReset = () => {
    setForm({ name: '', email: '', subject: '', message: '' });
    setErrors({});
    setSubmitted(false);
  };

  // One error renderer so every field is announced the same way. The leading
  // icon plus the word "שגיאה"/"Error" in the string means the failure is never
  // carried by the red colour alone.
  const FieldError = ({ id, children }) =>
    children ? (
      <p id={id} className="flex items-start gap-1.5 text-sm font-medium text-sp-danger dark:text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{children}</span>
      </p>
    ) : null;

  const inputBase = 'min-h-11 rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]';

  return (
    <div
      className="sp-shell min-h-screen bg-[#f8f1e3] dark:bg-sp-night-900 font-sp-body text-sp-ink-900 dark:text-sp-on-night"
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      {/* Warm night-book header */}
      <div className="bg-[#151a39] text-[#fff7e6] border-b border-[#f5d5a2]/20 py-9 sm:py-12 px-4 text-center">
        <div className="max-w-4xl mx-auto">
          <Link
            to="/"
            className="mx-auto mb-5 inline-flex min-h-11 items-center gap-2 rounded-sp-sm px-4 text-sm font-medium text-[#f5d5a2] hover:bg-white/10 hover:text-[#fff7e6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sp-gold-400 motion-safe:transition-colors"
          >
            <ArrowLeft aria-hidden="true" size={18} className="rtl:rotate-180" />
            {t("common.returnToHome")}
          </Link>
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.35 }}
          >
            <div className="inline-flex items-center justify-center w-14 h-14 bg-[#f5d5a2]/15 border border-[#f5d5a2]/30 rounded-2xl mb-4">
              <MessageSquare className="h-7 w-7 text-[#f5d5a2]" aria-hidden="true" />
            </div>
            <h1 className="font-sp-display text-3xl sm:text-4xl font-bold mb-3 text-[#fff7e6]">{t("contact.title")}</h1>
            <p className="text-[#fff0d5] text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
              {t("contact.subtitle")}
            </p>
          </motion.div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-10 sm:py-12">
        <div className="grid md:grid-cols-5 gap-8">

          {/* Start: Direct email card */}
          <motion.div
            className="md:col-span-2 space-y-4"
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.35, delay: prefersReduced ? 0 : 0.08 }}
          >
            <Card className="rounded-sp-md border border-[#e6dac4] dark:border-white/10 shadow-sp-1 bg-sp-card dark:bg-sp-night-800 overflow-hidden">
              <CardContent className="p-6 text-start">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-11 h-11 rounded-sp-sm bg-[#151a39] text-[#f5d5a2] border border-[#f5d5a2]/30 flex items-center justify-center shrink-0">
                    <Mail className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="font-sp-display text-lg font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{t("contact.emailLabel")}</h2>
                </div>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  dir="ltr"
                  className="inline-flex min-h-11 items-center text-[#151a39] dark:text-[#f5d5a2] font-semibold underline underline-offset-4 hover:text-[#7a4f1b] dark:hover:text-[#ffebc6] break-all text-sm rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                >
                  {SUPPORT_EMAIL}
                </a>
                <p className="mt-2 text-sm text-sp-ink-600 dark:text-sp-on-night-muted leading-relaxed">
                  {t("contact.responseTime")}
                </p>
              </CardContent>
            </Card>
          </motion.div>

          {/* End: Contact form */}
          <motion.div
            className="md:col-span-3"
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.35, delay: prefersReduced ? 0 : 0.12 }}
          >
            <Card className="rounded-sp-md border border-[#e6dac4] dark:border-white/10 shadow-sp-1 bg-sp-card dark:bg-sp-night-800 overflow-hidden">
              <CardContent className="p-6">
                {submitted ? (
                  <motion.div
                    className="text-center py-8"
                    initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: prefersReduced ? 0 : 0.25 }}
                  >
                    <div className="inline-flex items-center justify-center w-16 h-16 bg-sp-success-50 dark:bg-green-900/30 rounded-full mb-4">
                      <CheckCircle className="h-8 w-8 text-sp-success dark:text-green-400" aria-hidden="true" />
                    </div>
                    <h2 className="font-sp-display text-xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-2">
                      {t("contact.successTitle")}
                    </h2>
                    <p className="text-sp-ink-600 dark:text-sp-on-night-muted mb-6 text-sm leading-relaxed">
                      {t("contact.successText")}
                    </p>
                    <Button
                      variant="outline"
                      onClick={handleReset}
                      className="min-h-11 rounded-sp-sm border-[#d9c6a7] text-[#151a39] hover:bg-[#f8f1e3] dark:border-[#f5d5a2]/40 dark:text-[#f5d5a2] dark:hover:bg-sp-night-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                    >
                      {t("contact.sendAnother")}
                    </Button>
                  </motion.div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-5 text-start" noValidate>
                    <h2 className="font-sp-display text-lg font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-4">
                      {t("contact.formTitle")}
                    </h2>

                    <div role="alert" aria-live="assertive">
                      {Object.keys(errors).length > 0 && (
                        <div className="flex items-start gap-2 rounded-sp-sm border border-sp-danger/40 bg-sp-danger-50 p-3 text-sm font-medium text-sp-danger dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{t("contact.errors.summary")}</span>
                        </div>
                      )}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-name" className="text-sm font-medium text-sp-ink-900 dark:text-[#fff0d5] block text-start">
                          {t("contact.name")}
                        </Label>
                        <Input
                          id="contact-name"
                          value={form.name}
                          onChange={e => handleChange('name', e.target.value)}
                          placeholder={t("contact.namePlaceholder")}
                          required
                          aria-required="true"
                          aria-invalid={errors.name ? 'true' : undefined}
                          aria-describedby={errors.name ? 'contact-name-error' : undefined}
                          className={`${inputBase} ${errors.name ? 'border-sp-danger dark:border-red-400 focus:border-sp-danger' : 'border-[#d9c6a7] dark:border-white/15 focus:border-[#a56c36]'}`}
                        />
                        <FieldError id="contact-name-error">{errors.name}</FieldError>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-email" className="text-sm font-medium text-sp-ink-900 dark:text-[#fff0d5] block text-start">
                          {t("contact.email")}
                        </Label>
                        <Input
                          id="contact-email"
                          type="email"
                          inputMode="email"
                          value={form.email}
                          onChange={e => handleChange('email', e.target.value)}
                          placeholder={t("contact.emailPlaceholder")}
                          required
                          aria-required="true"
                          aria-invalid={errors.email ? 'true' : undefined}
                          aria-describedby={errors.email ? 'contact-email-error' : undefined}
                          className={`${inputBase} ${errors.email ? 'border-sp-danger dark:border-red-400 focus:border-sp-danger' : 'border-[#d9c6a7] dark:border-white/15 focus:border-[#a56c36]'}`}
                          dir="ltr"
                        />
                        <FieldError id="contact-email-error">{errors.email}</FieldError>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contact-subject" className="text-sm font-medium text-sp-ink-900 dark:text-[#fff0d5] block text-start">
                        {t("contact.subject")}
                      </Label>
                      <Select
                        dir={isRTL ? "rtl" : "ltr"}
                        value={form.subject}
                        onValueChange={val => handleChange('subject', val)}
                        required
                      >
                        <SelectTrigger
                          id="contact-subject"
                          aria-label={t("contact.subject")}
                          aria-required="true"
                          aria-invalid={errors.subject ? 'true' : undefined}
                          aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                          className={`${inputBase} ${errors.subject ? 'border-sp-danger dark:border-red-400 focus:border-sp-danger' : 'border-[#d9c6a7] dark:border-white/15 focus:border-[#a56c36]'}`}
                        >
                          <SelectValue placeholder={t("contact.subjectPlaceholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="general">{t("contact.subjects.general")}</SelectItem>
                          <SelectItem value="bug">{t("contact.subjects.bug")}</SelectItem>
                          <SelectItem value="billing">{t("contact.subjects.billing")}</SelectItem>
                          <SelectItem value="feature">{t("contact.subjects.feature")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FieldError id="contact-subject-error">{errors.subject}</FieldError>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contact-message" className="text-sm font-medium text-sp-ink-900 dark:text-[#fff0d5] block text-start">
                        {t("contact.message")}
                      </Label>
                      <Textarea
                        id="contact-message"
                        value={form.message}
                        onChange={e => handleChange('message', e.target.value)}
                        placeholder={t("contact.messagePlaceholder")}
                        required
                        aria-required="true"
                        aria-invalid={errors.message ? 'true' : undefined}
                        aria-describedby={errors.message ? 'contact-message-error' : undefined}
                        rows={5}
                        className={`rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 resize-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] ${errors.message ? 'border-sp-danger dark:border-red-400 focus:border-sp-danger' : 'border-[#d9c6a7] dark:border-white/15 focus:border-[#a56c36]'}`}
                      />
                      <FieldError id="contact-message-error">{errors.message}</FieldError>
                    </div>

                    <Button
                      type="submit"
                      disabled={submitting}
                      className="w-full min-h-12 bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] rounded-sp-sm py-3 font-semibold shadow-sp-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
                    >
                      {submitting ? (
                        <span className="flex items-center gap-2 justify-center">
                          <span className="h-4 w-4 border-2 border-current/40 border-t-current rounded-full motion-safe:animate-spin" />
                          {t("contact.sending")}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 justify-center">
                          <Send className="h-4 w-4" aria-hidden="true" />
                          {t("contact.send")}
                        </span>
                      )}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
