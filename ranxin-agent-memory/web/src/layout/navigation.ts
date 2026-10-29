import { ref } from 'vue'
import {
  SpeedometerOutline,
  BulbOutline,
  BookOutline,
  PulseOutline,
  SettingsOutline,
  HelpCircleOutline,
} from '@vicons/ionicons5'

export interface NavItem {
  path: string
  label: string
  en: string
  icon: unknown
}

export const navigation: NavItem[] = [
  { path: '/overview', label: '总览', en: 'Overview', icon: SpeedometerOutline },
  { path: '/memories', label: '记忆池', en: 'Memories', icon: BulbOutline },
  { path: '/project-knowledge', label: '项目知识库', en: 'Knowledge', icon: BookOutline },
  { path: '/status', label: '服务状态', en: 'Status', icon: PulseOutline },
  { path: '/settings', label: '设置', en: 'Settings', icon: SettingsOutline },
  { path: '/guide', label: '接入指南', en: 'Guide', icon: HelpCircleOutline },
]

export const mobileNavOpen = ref(false)

export const currentNav = (path: string): NavItem | undefined =>
  navigation.find(item => item.path === path)
