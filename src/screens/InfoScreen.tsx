import React, { useState } from 'react';
import { Linking, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { AppCtx } from '../types';
import { shared, align } from '../theme';

export default function InfoScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl } = ctx; const a = align(rtl);
  const [section, setSection] = useState<'about' | 'faq' | 'contact'>('about');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [msg, setMsg] = useState('');
  const [demoShown, setDemoShown] = useState(false);

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.content}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 8 }}>
        {(['about', 'faq', 'contact'] as const).map((s) => (
          <TouchableOpacity key={s} style={[shared.chip, section === s && shared.chipActive, { flex: 1, alignItems: 'center' }]} onPress={() => setSection(s)}>
            <Text style={[shared.chipText, section === s && shared.chipTextActive]}>{t(s)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {section === 'about' ? (<>
        <View style={shared.card}>
          <Text style={[shared.h2, a]}>{t('aboutTitle')}</Text>
          {[t('aboutP1'), t('aboutP2'), t('aboutP3'), t('aboutP4'), t('aboutP5')].map((p, i) => <Text key={i} style={[shared.body, a, { marginTop: 8 }]}>{p}</Text>)}
        </View>
        <View style={shared.card}>
          <Text style={[shared.h2, a]}>{t('promiseTitle')}</Text>
          {[t('promise1'), t('promise2'), t('promise3'), t('promise4')].map((p, i) => <Text key={i} style={[shared.body, a, { marginTop: 6 }]}>• {p}</Text>)}
          <Text style={[shared.body, a, { marginTop: 8 }]}>{t('promiseEnd')}</Text>
        </View>
      </>) : null}

      {section === 'faq' ? (<>
        <Text style={[shared.h2, a]}>{t('faqTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('faqSub')}</Text>
        {([['faq1Q', 'faq1A'], ['faq2Q', 'faq2A'], ['faq3Q', 'faq3A'], ['faq4Q', 'faq4A']] as const).map(([q, ans]) => (
          <View key={q} style={shared.card}><Text style={[shared.h3, a]}>{t(q)}</Text><Text style={[shared.body, a, { marginTop: 6 }]}>{t(ans)}</Text></View>
        ))}
      </>) : null}

      {section === 'contact' ? (<>
        <Text style={[shared.h2, a]}>{t('contactTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('contactSub')}</Text>
        <View style={shared.card}>
          <Text style={[shared.h3, a]}>{t('reportAbuseTitle')}</Text>
          <Text style={[shared.body, a, { marginTop: 6 }]}>{t('reportAbuseText')}</Text>
          <TouchableOpacity style={[shared.btnSecondary, { marginTop: 10 }]} onPress={() => Linking.openURL('mailto:mabboud31@gmail.com?subject=' + encodeURIComponent('Report inappropriate activity in Harmony'))}><Text style={shared.btnSecondaryText}>{t('openMail')}</Text></TouchableOpacity>
        </View>
        <View style={shared.card}>
          <Text style={[shared.h3, a]}>{t('sendMessage')}</Text>
          <Text style={[shared.muted, a]}>{t('sendMessageSub')}</Text>
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('nameOptional')}</Text>
          <TextInput style={[shared.input, a]} value={name} onChangeText={setName} />
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('email')}</Text>
          <TextInput style={[shared.input, a]} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('message')}</Text>
          <TextInput style={[shared.input, a, { minHeight: 100 }]} value={msg} onChangeText={setMsg} multiline />
          <TouchableOpacity style={[shared.btnPrimary, { marginTop: 12 }]} onPress={() => {
            const subject = encodeURIComponent('Message from Harmony app');
            const body = encodeURIComponent((name ? name + '\n' : '') + (email ? email + '\n\n' : '') + msg);
            Linking.openURL(`mailto:mabboud31@gmail.com?subject=${subject}&body=${body}`).then(() => setDemoShown(true)).catch(() => {});
          }}><Text style={shared.btnPrimaryText}>{t('sendDemo')}</Text></TouchableOpacity>
          <Text style={[shared.small, a, { marginTop: 8 }]}>{t('demoNote')}</Text>
          {demoShown ? <Text style={[shared.ok, a, { marginTop: 8 }]}>{t('demoShown')}</Text> : null}
        </View>
        <View style={shared.card}>
          <Text style={[shared.h3, a]}>{t('otherWays')}</Text>
          <Text style={[shared.body, a, { marginTop: 6 }]}>{t('otherWaysText')}</Text>
          <Text style={[shared.body, a, { marginTop: 6 }]}>{t('emailLabel')}</Text>
          <TouchableOpacity style={[shared.btnSecondary, { marginTop: 10 }]} onPress={() => Linking.openURL('mailto:mabboud31@gmail.com')}><Text style={shared.btnSecondaryText}>{t('openMail')}</Text></TouchableOpacity>
          <Text style={[shared.body, a, { marginTop: 10 }]}>{t('contactEnd1')}</Text>
          <Text style={[shared.body, a, { marginTop: 6 }]}>{t('contactEnd2')}</Text>
        </View>
      </>) : null}
      <Text style={[shared.small, { textAlign: 'center' }]}>{t('footer')}</Text>
    </ScrollView>
  );
}
