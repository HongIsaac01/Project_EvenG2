// Composition root: build Model -> ViewModels -> Views and wire them together.
import { DeviceConnectType, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createStorage } from './core/storage'
import { scanPairing } from './core/pairing'
import { createRecorder } from './core/recorder'
import { RelayViewModel } from './core/RelayViewModel'
import { PhoneViewModel } from './phone/PhoneViewModel'
import { GlassesViewModel } from '../glasses/GlassesViewModel'
import { bindPhoneView } from './phone/PhoneView'
import { bindGlassesView } from '../glasses/GlassesView'

const bridge = await waitForEvenAppBridge()
const storage = createStorage(bridge)

const saved = await storage.load()
const relay = new RelayViewModel(storage, saved)
const recorder = createRecorder(bridge)
recorder.setLimit(saved.recLimit)
const phone = new PhoneViewModel(relay, () => scanPairing(bridge), recorder, storage, saved.sttEnabled, saved.recLimit)
const glasses = new GlassesViewModel(relay, () => bridge.shutDownPageContainer(1), recorder)

bindGlassesView(bridge, glasses)

// Phone shows "connect your glasses" while the G2 is not linked to the Even app.
const glassesState = (t?: string) => t === DeviceConnectType.Connected ? 'connected' : t ? 'off' : 'unknown'
bridge.getDeviceInfo().then(d => phone.setGlasses(glassesState(d?.status?.connectType))).catch(() => {})
bridge.onDeviceStatusChanged(s => phone.setGlasses(glassesState(s.connectType)))
bindPhoneView(document.querySelector<HTMLElement>('#app')!, phone)
relay.start()
