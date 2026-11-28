import React from 'react'

export default function TermsOfServiceContent({ colors }) {
  const c = {
    text: colors?.text,
    link: colors?.blue,
    border: colors?.bg3,
  }

  const h2Style = { color: c.text, borderBottom: `1px solid ${c.border}` }
  const strongStyle = { color: c.text }
  const aStyle = { color: c.link }

  return (
    <>
      <p style={{ opacity: 0.5, fontSize: '0.85rem', marginBottom: '1.4rem' }}>Last Updated: November 27, 2026</p>

      <section>
        <h2 style={h2Style}>1. Acceptance of Terms</h2>
        <p>
          By installing, accessing, or using Gateway Forge (the &ldquo;Software&rdquo;), you agree to these Terms of Service.
          If you do not agree, do not use the Software.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>2. Software Model</h2>
        <p>
          Gateway Forge is an offline-first desktop application. The Software does not require account registration,
          subscription, or login for core usage.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>3. Open-Source License</h2>
        <p>
          Gateway Forge is distributed as open-source software. Your rights to use, copy, modify, and distribute the
          Software are governed by the included open-source license.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>4. Your Content</h2>
        <p>
          You retain ownership of content you create with the Software, including project files, documents, maps, and related data.
          You are responsible for backing up your own local data.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>5. Acceptable Use</h2>
        <p>You agree not to use the Software to violate applicable law or infringe others&rsquo; rights.</p>
      </section>

      <section>
        <h2 style={h2Style}>6. Third-Party Services</h2>
        <p>
          Optional integrations may connect directly to third-party services (for example, AI providers). Use of those services
          is subject to each provider&rsquo;s own terms and policies.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>7. Disclaimer of Warranties</h2>
        <p>
          THE SOFTWARE IS PROVIDED &ldquo;AS IS&rdquo; WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF
          MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>8. Limitation of Liability</h2>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, GATEWAY FORGE LLC AND CONTRIBUTORS WILL NOT BE LIABLE FOR INDIRECT,
          INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR EXEMPLARY DAMAGES ARISING FROM USE OF THE SOFTWARE.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>9. Changes to Terms</h2>
        <p>
          These Terms may be updated over time. Continued use of the Software after updates means you accept the revised Terms.
        </p>
      </section>

      <section>
        <h2 style={h2Style}>10. Contact</h2>
        <p>
          Questions about these terms can be sent to{' '}
          <a href="mailto:contact@gatewayforge.com" style={aStyle}>contact@gatewayforge.com</a>.
        </p>
      </section>
    </>
  )
}
