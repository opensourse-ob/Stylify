import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import {
  clearRecoveryFlow,
  expireRecoveryFlow,
  getRecoveryFlowState,
  markRecoveryAuthInitialized,
  observeRecoveryAuthEvent,
  subscribeToRecoveryFlow,
  type RecoveryFlowState,
} from '../services/recoveryFlow'

supabase.auth.onAuthStateChange((event, session) => {
  observeRecoveryAuthEvent(event, Boolean(session))
})

type AuthContextType = {
  user: User | null
  session: Session | null
  loading: boolean
  signUp: (email: string, password: string) => Promise<Session | null>
  signIn: (email: string, password: string) => Promise<User>
  signOut: () => Promise<void>
  recoveryStatus: RecoveryFlowState['status']
  clearPasswordRecovery: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recoveryFlow, setRecoveryFlow] = useState(getRecoveryFlowState)

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession()
      .then(({ data }) => {
        if (!mounted) return
        setSession(data.session)
        setUser(data.session?.user ?? null)
        setLoading(false)
        markRecoveryAuthInitialized()
      })
      .catch(() => {
        if (!mounted) return
        setSession(null)
        setUser(null)
        setLoading(false)
        markRecoveryAuthInitialized()
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => subscribeToRecoveryFlow(setRecoveryFlow), [])

  useEffect(() => {
    if (recoveryFlow.status !== 'ready') return
    const remaining = recoveryFlow.expiresAt - Date.now()
    if (remaining <= 0) {
      expireRecoveryFlow()
      return
    }
    const timer = window.setTimeout(() => expireRecoveryFlow(), remaining)
    return () => window.clearTimeout(timer)
  }, [recoveryFlow])

  const value = useMemo(
    () => ({
      user,
      session,
      loading,
      recoveryStatus: recoveryFlow.status,
      clearPasswordRecovery: clearRecoveryFlow,
      async signUp(email: string, password: string) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
        })
        if (error) throw error
        return data.session
      },
      
      async signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) throw error

  if (!data.user) {
    throw new Error('User was not returned after sign in')
  }

  return data.user
},
      async signOut() {
        const { error } = await supabase.auth.signOut()
        if (error) throw error
      },
    }),
    [user, session, loading, recoveryFlow.status]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return context
}
