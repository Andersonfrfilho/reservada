// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LegalTemplateSet } from './legal.types';

const PRIVACY = `This policy explains, in plain language, how {{displayName}} takes care of your personal data when you use this website, make a reservation or talk to us on WhatsApp, in compliance with the Brazilian General Data Protection Law (LGPD, Law No. 13,709/2018).

## 1. Who is responsible for your data

{{controllerIdentity}}

Contact us about anything in this policy {{contactSentence}}.

## 2. What data we collect

- **Reservation and quote requests made on the website:** name, phone, e-mail, CPF (Brazilian taxpayer ID), dates, number of people, notes and, when the reservation is made on behalf of a company, the billing data (CNPJ, company name and address) and the data of the companions you provide.
- **Who is coming and what the accommodation needs:** how many adults and children, the age of each child (in months for babies) and whether a crib is needed, so we can prepare your stay.
- **Welcome surprise and offers (all optional):** gender, date of birth (yours and your companions'), a special occasion (birthday, honeymoon, celebration), its date and something you love, such as a wine or a chocolate. We use this data to **prepare welcome surprises**, to check the minimum age for some items and, **only if you tick the separate box "I want to receive personalized offers"**, to show you suggestions and offers that match your profile (for example an extra or a coupon). Only the team sees this data, and it does not appear in exported reports or in the system's operational logs. The team may use the birthday to remember the date and suggest a treat (for example, by zodiac sign); you do not see this suggestion. If you do not provide it, nothing changes in your reservation.
- **Guest area account:** name, phone, e-mail and CPF. The CPF is not stored in readable form: we keep only an irreversible fingerprint of it and its last digits, so you can identify yourself and to prevent duplicate accounts. The password is stored in protected form (never in plain text).
- **Billing CPF and address (optional, with your consent):** so you do not have to type them again when you generate a boleto, we keep your CPF and billing address, encrypted field by field (never readable, never in logs or WhatsApp messages); the screen shows the CPF only masked. The legal basis is your consent (LGPD, art. 7, I). You can change the address, or delete the CPF and the address, at any time in My account > Profile > Billing CPF and address, and they are also erased when you ask for your account to be deleted. If someone else or a company pays the boleto, their CPF or CNPJ and address are used for that charge only and are not kept. The CPF of your own account, which you gave at sign-up to identify you, is kept encrypted when you type it to issue a boleto, so we do not ask again; the address is kept only if you tick the option.
- **CPF for the tax invoice (NFS-e):** to issue the service invoice for your payments we keep your CPF (never in logs or messages, and the screen shows it only masked), separate from the optional boleto CPF. The legal basis is a legal obligation (LGPD, art. 7, II). It is kept for 5 years, as the tax obligation requires; if an invoice was issued, the CPF stays for that period even if you ask for your account to be deleted (LGPD, art. 16, I), and it is erased if there is no invoice.
- **Google Calendar (optional, with your consent):** if you connect your Google account in the guest area, we keep its e-mail (shown only masked) and an access token, **encrypted**, which never appears on screen or in logs. For each reservation of your account we send to your Google Calendar only the package name, the dates and times, the number of guests, the reservation code, the link to the reservation in your account and the address to get there; **never** CPF, phone, e-mail, amounts, notes, date of birth or companions. The app only accesses the calendar it creates itself in your account ("Reservations — company name"), never your other calendars.
- **WhatsApp conversations:** your phone number, profile name, the messages exchanged with our service (bot and team) and the files, photos or audio you send.
- **Coupons and campaigns:** the name, e-mail or phone you provide to receive a coupon.
- **Technical data:** IP address and access logs, used for security and to prevent abuse. Measurement and advertising cookies are only activated after you accept them in the cookie notice.

We do not ask for sensitive data (health, religion, politics, etc.). If you write it in a message or in a notes field, it will be handled with the same care and only to serve your request.

## 3. What we use it for and the legal basis

Each use of the data has a legal basis under the LGPD (art. 7):

- **Receiving, confirming, changing and cancelling reservations and requests:** performance of a contract or of preliminary procedures at your request (item V).
- **Preparing the accommodation (children's ages, crib):** performance of a contract or of preliminary procedures at your request (item V).
- **Preparing the welcome surprise (gender, date of birth, occasion, what you love):** consent (item I), given when you fill in these optional fields, which you can withdraw at any time by telling the team.
- **Showing personalized offers and suggestions based on your profile:** consent (item I), given separately, in the box "I want to receive personalized offers" (unticked by default). You can revoke it whenever you like, in your guest area (Profile), and the suggestions stop appearing; reservations already made do not change.
- **Answering your messages and providing support:** performance of a contract or preliminary procedures (item V).
- **Creating and maintaining your guest area account:** performance of a contract (item V).
- **Sending e-mails and messages about your reservation (confirmation, reminder, date change):** performance of a contract (item V).
- **Showing your reservations in your own Google calendar:** consent (item I), given by clicking "Connect" in the Profile of the guest area. You can revoke it at any time, with "Disconnect" in the Profile or in your Google account permissions; when you disconnect, we delete the calendar created and its events.
- **Sending coupons and news:** consent (item I), which you can withdraw at any time.
- **Measuring site use and advertising (analytics cookies):** consent (item I), given in the cookie notice.
- **Keeping tax, accounting and reservation records:** compliance with a legal or regulatory obligation (item II).
- **Security, fraud prevention and defence in case of a dispute:** legitimate interest (item IX) and regular exercise of rights (item VI).

## 4. Who we share it with

We do not sell your data. It is shared only with those who need it for the service to work, always under contract:

- **Meta (WhatsApp):** conversations go through the WhatsApp Business platform, from Meta, which acts as the processor of the service. WhatsApp has its own privacy policy.
- **E-mail provider:** to send the messages about your reservation.
- **Hosting and database provider:** where the system and the data are stored.
- **Google (Calendar):** only if you connect your account, to create and keep your reservations' events in your calendar.
- **Measurement tools (Google, Meta Pixel):** only if you accept analytics cookies.
- **Authorities:** when the law or a court order requires it.

Some of these suppliers have servers outside Brazil. In those cases, the international transfer follows the LGPD (art. 33), with contracts and safeguards offering equivalent protection.

## 5. How long we keep it

- **Reservations, requests and tax data:** for the period required by tax and accounting law and, after that, only what is needed to defend ourselves in a possible dispute.
- **Guest area account:** while it exists. You can ask for its deletion at any time (see [Data deletion]({{deletionUrl}})).
- **WhatsApp conversations:** for as long as needed to provide the service and to prove what was agreed.
- **Coupons and campaigns:** until you withdraw consent or the campaign ends.
- **Personalized offers:** until you revoke consent in the guest area or ask for the account to be deleted.
- **Google Calendar:** the token and the link exist until you disconnect or ask for the account to be deleted; in both cases access is revoked and the calendar created is deleted.
- **Security logs (IP and access):** for short periods and only for security.

When the period ends, the data is deleted or anonymized.

## 6. Your rights (LGPD, art. 18)

You may ask, at any time and free of charge, for:

- confirmation that we process your data and access to it;
- correction of incomplete, inaccurate or outdated data;
- anonymization, blocking or deletion of unnecessary data or data processed in breach of the law;
- portability of the data to another provider, upon express request;
- deletion of data processed with your consent;
- information about whom we share the data with;
- information about the possibility of not giving consent and the consequences of refusing;
- revocation of consent and review of decisions made solely by automated means.

**How to ask:** {{contactSentence}} or, if you have an account, through the [guest area]({{accountUrl}}). To ask for your data to be deleted, follow the steps in [Data deletion]({{deletionUrl}}). We reply within {{deletionDays}} days. If you are not satisfied, you may also complain to the Brazilian National Data Protection Authority (ANPD).

## 7. Security

We use encrypted connections (HTTPS), protected passwords, role-based access control for the team, activity logs and backups. No system is completely immune, but we will notify you and the ANPD if an incident occurs that may cause significant harm.

## 8. Cookies

We use essential cookies for the site to work (for example, to keep you signed in to your account). Analytics and advertising cookies are only activated if you accept them in the cookie notice, and you can change your mind by clearing the site's data in your browser.

## 9. Children and teenagers

The site is intended for adults. Data of children and teenagers (for example, the age of those who will stay) is processed only with the consent of one of the parents or guardians, and only to organize the stay, in the child's best interest.

## 10. Changes to this policy

We may update this policy when the service or the law changes. The date of the last update appears at the top of the page; relevant changes will be announced on the site or through our service channels.`;

const TERMS = `These terms explain how to use the website and the WhatsApp service of {{displayName}}. By using them, you agree to what is written here. If you do not agree, please do not use the services.

## 1. Who we are

{{controllerIdentity}}

## 2. What the site and the service offer

The site presents the company and lets you send reservation requests, quote requests, table reservations and advance orders. The WhatsApp service answers questions and collects the same requests, with the help of a bot and, when necessary, a member of the team.

## 3. How a reservation request works

- A request made on the site or on WhatsApp is a **reservation request**: it is only guaranteed after our team **confirms** it by e-mail, WhatsApp or in your guest area.
- Until it is confirmed, the date may be refused or adjusted, for example if it is already taken.
- You are responsible for the accuracy of the data you provide (name, phone, CPF, number of people and dates).

## 4. Prices and availability

The prices and conditions shown on the site and on WhatsApp are for information and may change without notice. The amount confirmed by the team when the reservation is confirmed prevails. Photos and descriptions are illustrative and may differ slightly.

## 5. Cancellation and date changes

Cancellation, date changes and any refunds follow the company's rules for the chosen package or service, stated in the reservation confirmation and in the service's frequently asked questions. Where allowed, you can ask to change the date in your [guest area]({{accountUrl}}) or by contacting the team {{contactSentence}}.

{{cancellationRules}}

Nothing here removes the rights granted to you by the Brazilian Consumer Protection Code, including the right of withdrawal in distance purchases, where applicable.

## 6. Your account

To access the guest area you use your identification data. Keep your password safe and tell us if you suspect misuse. We may temporarily block access after several wrong attempts, to protect you.

## 7. Proper use

You may not use the site or WhatsApp to defraud reservations, send illegal, offensive or malicious content, try to access restricted areas, overload the system or collect other people's data.

## 8. Personal data

The processing of your data is described in our [Privacy Policy]({{privacyUrl}}). To ask for your data to be deleted, see [Data deletion]({{deletionUrl}}).

## 9. Liability

We do our best to keep the site and the service available and correct, but we do not guarantee uninterrupted operation or the total absence of errors. We are not liable for unavailability of third-party services (such as WhatsApp, the internet or the e-mail provider) nor for losses caused by incorrect information you provide, within the limits of the law.

## 10. Intellectual property

The name, brand, texts, photos and other content of the site belong to {{displayName}} or to those who licensed them, and may not be copied or used commercially without authorization.

## 11. Changes to the terms

We may update these terms. The date of the last update appears at the top of the page. Reservations already confirmed follow the conditions in force on the date of confirmation.

## 12. Governing law and jurisdiction

These terms are governed by the laws of Brazil. The parties elect {{jurisdiction}} to settle any disputes, without prejudice to the consumer's right to bring the action in the courts of their own domicile.

## 13. Contact

Questions about these terms: {{contactSentence}}.`;

const DELETION = `You have the right to ask {{displayName}} to delete your personal data (LGPD, art. 18, VI). This page explains how to ask and what happens next.

## How to ask for deletion

**Option 1 — through your account on the site (fastest)**

1. Sign in to the [guest area]({{accountUrl}}) with your phone and CPF (or e-mail and password).
2. Open the **Profile** tab.
3. Click **Delete my account and my data** and confirm.

This sends the request to our team and shows a confirmation on the screen.

**Option 2 — by message**

Send the request {{contactSentence}}, writing "I want to delete my data" and giving the **full name** and the **phone number** used in your reservations or conversations. If you ask by e-mail, use the same e-mail you registered. We may ask for a simple identity confirmation, so that nobody deletes another person's data.

{{contactChannels}}

## What happens next

1. We register the request and notify the responsible team.
2. We check your identity, if necessary.
3. We delete or anonymize your data within **{{deletionDays}} days** and tell you when it is done, through the same channel as the request.

## What is deleted

- your guest area account and access to it;
- your registration (name, phone, e-mail and CPF identification);
- the WhatsApp conversations and the files you sent;
- the connection to your Google Calendar (access revoked and the calendar created deleted);
- campaign contacts and coupons;
- the personal data of registered companions.

## What we may need to keep

The law requires us to keep some records even after your request, and only for the required time:

- data on completed reservations and orders that support tax and accounting documents;
- records needed to defend ourselves in judicial, administrative or arbitration proceedings;
- security and audit records (for example, the history of your own deletion request).

This data stays blocked for any other use and is deleted when the legal period ends. Future reservations not yet completed can be cancelled by you before the deletion; if they remain pending, we will contact you.

## Questions

Contact us {{contactSentence}}. More details on how we process data are in the [Privacy Policy]({{privacyUrl}}).`;

export const LEGAL_TEMPLATES_EN: LegalTemplateSet = { privacy: PRIVACY, terms: TERMS, deletion: DELETION };
