// Supabase Edge Function: send-email
// Authenticates the caller via Supabase JWT, renders branded GPL HTML + text email templates,
// and dispatches queued notifications via Resend when RESEND_API_KEY is configured.
// Falls back cleanly to 'in_app_only' when email credentials are not configured.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderGplEmailHtml(subject: string, bodyText: string, eventType: string): string {
  const safeSubject = escapeHtml(subject)
  const safeBody = escapeHtml(bodyText).replace(/\n/g, '<br/>')
  const badge = escapeHtml(eventType.replace(/_/g, ' ').toUpperCase())

  return `
    <div style="background:#101112;color:#F2F0E9;font-family:Inter,Arial,sans-serif;padding:32px 16px;">
      <div style="max-width:560px;margin:0 auto;border:1px solid #2E3033;background:#17181A;">
        <div style="padding:20px 24px;border-bottom:1px solid #252628;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:20px;font-weight:800;letter-spacing:2px;color:#F2F0E9;">GPL</span>
          <span style="font-size:11px;font-weight:700;letter-spacing:2px;color:#C7A35A;">GIBBARS PREMIER LEAGUE</span>
        </div>
        <div style="padding:28px 24px;">
          <div style="display:inline-block;border:1px solid #C7A35A;padding:4px 10px;font-size:10px;font-weight:700;letter-spacing:2px;color:#C7A35A;margin-bottom:16px;">
            ${badge}
          </div>
          <h1 style="margin:0 0 14px 0;font-size:22px;line-height:1.3;color:#F2F0E9;">${safeSubject}</h1>
          <p style="margin:0;font-size:14px;line-height:1.7;color:#A3A096;">${safeBody}</p>
        </div>
        <div style="padding:16px 24px;border-top:1px solid #252628;background:#101112;font-size:11px;color:#A3A096;">
          TWO TEAMS. ONE TROPHY. EVERY BID COUNTS.
        </div>
      </div>
    </div>
  `
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    const fromAddress = Deno.env.get('GPL_EMAIL_FROM') ?? 'GPL Auction <onboarding@resend.dev>'

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      throw new Error('Missing Supabase server environment variables.')
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing bearer authorization.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userData, error: userErr } = await userClient.auth.getUser()
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey)
    const { data: callerProfile } = await adminClient
      .from('user_profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle()

    const isOwner = callerProfile?.role === 'owner'
    const body = await req.json().catch(() => ({}))
    const notificationId: string | undefined = body?.notificationId

    let query = adminClient
      .from('email_notifications')
      .select('*')
      .eq('status', 'queued')
      .order('created_at', { ascending: true })
      .limit(25)

    if (notificationId) {
      query = query.eq('id', notificationId)
    }

    // Non-owners may only dispatch their own queued notifications
    if (!isOwner) {
      query = query.eq('recipient_user_id', userData.user.id)
    }

    const { data: rows, error } = await query
    if (error) throw error

    if (!rows || rows.length === 0) {
      return new Response(
        JSON.stringify({
          processed: 0,
          sent: 0,
          in_app_only: 0,
          email_configured: Boolean(resendApiKey),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    let sentCount = 0
    let inAppCount = 0

    for (const row of rows) {
      if (!resendApiKey) {
        await adminClient
          .from('email_notifications')
          .update({
            status: 'in_app_only',
            error_message: 'RESEND_API_KEY not configured; delivered via in-app notification center.',
          })
          .eq('id', row.id)
        inAppCount++
        continue
      }

      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [row.recipient_email],
          subject: row.subject,
          text: row.body_text,
          html: renderGplEmailHtml(row.subject, row.body_text, row.event_type),
        }),
      })

      if (resp.ok) {
        await adminClient
          .from('email_notifications')
          .update({ status: 'sent', error_message: null })
          .eq('id', row.id)
        sentCount++
      } else {
        const errText = await resp.text()
        await adminClient
          .from('email_notifications')
          .update({ status: 'failed', error_message: errText.slice(0, 500) })
          .eq('id', row.id)
      }
    }

    return new Response(
      JSON.stringify({
        processed: rows.length,
        sent: sentCount,
        in_app_only: inAppCount,
        email_configured: Boolean(resendApiKey),
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }
})
