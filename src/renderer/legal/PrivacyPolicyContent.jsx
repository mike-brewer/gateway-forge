import React from 'react'

export default function PrivacyPolicyContent({ colors }) {
  const c = {
    text: colors?.text,
    link: colors?.blue,
    border: colors?.bg3,
  }

  const h2Style = { color: c.text, borderBottom: `1px solid ${c.border}` }
  const aStyle = { color: c.link }

  return (
    <>
      <p style={{ opacity: 0.5, fontSize: '0.85rem', marginBottom: '1.4rem' }}>Last Updated: November 27, 2026</p>

      <section>
        <h2 style={h2Style}>Overview</h2>
        <p>
          Gateway Forge is a local-first desktop application. The app is designed to run offline and does not require an account,
          email address, or sign-in to use core features.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Data We Collect</h2>
        <p>
          We do not collect personal data through the desktop app. We do not collect account data, payment data, analytics data,
          or usage telemetry from app usage.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Tracking and Analytics</h2>
        <p>
          The desktop app does not use analytics or tracking systems. No user behavior is tracked by us in the app.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Where Your Data Lives</h2>
        <p>
          Project data is stored locally on your device. By default, your project content is not uploaded to Gateway Forge servers.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Third-Party Services</h2>
        <p>
          Some optional features may connect directly to third-party services you configure (for example, AI provider plugins).
          When you use those optional integrations, your requests are sent directly to that provider under that provider&rsquo;s terms
          and privacy policy.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Open-Source Transparency</h2>
        <p>
          Gateway Forge is open source. You can review the source code and license terms in the project repository and distribution.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Website Notice</h2>
        <p>
          This policy describes the desktop application. If you visit external websites (including gatewayforge.com), those services
          may have separate privacy practices.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Children&rsquo;s Privacy</h2>
        <p>
          The desktop app is not intended to collect personal information from children.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy from time to time. The &ldquo;Last Updated&rdquo; date reflects the latest revision.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>Contact</h2>
        <p>
          Questions about this policy can be sent to{' '}
          <a href="mailto:contact@gatewayforge.com" style={aStyle}>contact@gatewayforge.com</a>.
        </p>
      </section>
    </>
  )
}
