import { defineField, defineType } from 'sanity'

export const contactSettings = defineType({
  name: 'contactSettings',
  title: 'Contact Details',
  type: 'document',
  fields: [
    defineField({
      name: 'enquiryRecipients',
      title: 'Enquiry Emails Go To',
      description:
        'Every website enquiry (buy, viewing, short stay, virtual tour) and newsletter sign-up is emailed here through Mailtrap. Add more than one address to copy colleagues in. If this is left empty, emails go to info@kaararealtygroup.com.',
      type: 'array',
      of: [
        {
          type: 'string',
          validation: (rule) =>
            rule.regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, { name: 'email' }).error('Enter a valid email address'),
        },
      ],
      initialValue: ['info@kaararealtygroup.com'],
      validation: (rule) =>
        rule.min(1).warning('With no address here, enquiries go to info@kaararealtygroup.com.'),
    }),
    defineField({
      name: 'email',
      title: 'Contact Email',
      description: 'The public address shown on the website. Enquiry forms use the list above.',
      type: 'string',
    }),
    defineField({
      name: 'phone',
      title: 'Phone Number',
      type: 'string',
    }),
    defineField({
      name: 'address',
      title: 'Office Address',
      type: 'text',
      rows: 3,
    }),
    defineField({
      name: 'whatsapp',
      title: 'WhatsApp Number',
      description: 'International format without spaces or a plus sign, e.g., 254712345678',
      type: 'string',
    }),
    defineField({
      name: 'callingHours',
      title: 'Calling Hours',
      description: 'Shown next to the preferred calling time field on enquiry forms',
      type: 'string',
    }),
    defineField({
      name: 'openingHours',
      title: 'Opening Hours',
      description:
        'For Google and AI assistants, in this form: Mo-Fr 08:30-17:30, Sa 09:00-13:00 (Mo Tu We Th Fr Sa Su, 24-hour times). Leave empty if viewings are by appointment only.',
      type: 'string',
    }),
    defineField({
      name: 'officeLatitude',
      title: 'Office Map Position: Latitude',
      description: 'From Google Maps: right-click the office and copy the first number, e.g., -1.2676.',
      type: 'number',
      validation: (rule) => rule.min(-90).max(90),
    }),
    defineField({
      name: 'officeLongitude',
      title: 'Office Map Position: Longitude',
      description: 'The second number, e.g., 36.8108.',
      type: 'number',
      validation: (rule) => rule.min(-180).max(180),
    }),
    defineField({
      name: 'mapUrl',
      title: 'Google Maps Embed URL',
      type: 'url',
    }),
    defineField({
      name: 'registrationName',
      title: 'Registered Company Name',
      type: 'string',
    }),
    defineField({
      name: 'registrationNumber',
      title: 'Company Registration Number',
      description: 'Displayed in the footer alongside the verification QR code',
      type: 'string',
    }),
    defineField({
      name: 'registrationQr',
      title: 'Registration QR Code',
      description:
        'QR image linking to the company registration record. Shown in the footer as a trust builder.',
      type: 'image',
    }),
    defineField({
      name: 'registrationUrl',
      title: 'Registration Verification Link',
      description: 'Where the QR code points. Used as the link target under the code.',
      type: 'url',
    }),
  ],
})
