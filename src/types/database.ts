
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_type": Database["public"]['Enums']["audit_actor_type"],"id": string,"metadata": NonNullable<Json>,"occurred_at": string,"target_id": string | null,"target_type": string | null,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_type": Database["public"]['Enums']["audit_actor_type"],"id"?: string,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"target_id"?: string | null,"target_type"?: string | null,"workspace_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["audit_actor_type"],"id"?: string,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"target_id"?: string | null,"target_type"?: string | null,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"availability_rules": {
                  Row: {
                    "created_at": string,"end_time": string,"id": string,"minutes": unknown,"start_time": string,"updated_at": string,"valid_from": string | null,"valid_to": string | null,"validity": unknown,"weekday": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_time": string,"id"?: string,"minutes"?: never,"start_time": string,"updated_at"?: string,"valid_from"?: string | null,"valid_to"?: string | null,"validity"?: never,"weekday": number,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"end_time"?: string,"id"?: string,"minutes"?: never,"start_time"?: string,"updated_at"?: string,"valid_from"?: string | null,"valid_to"?: string | null,"validity"?: never,"weekday"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_rules_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"business_settings": {
                  Row: {
                    "address": NonNullable<Json>,"auto_confirm": boolean,"cancellation_policy": NonNullable<Json>,"created_at": string,"description": string | null,"enabled_payment_methods": (string)[],"max_lead_days": number,"min_lead_minutes": number,"pending_hold_minutes": number,"reschedule_policy": NonNullable<Json>,"slot_granularity_minutes": number,"updated_at": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: NonNullable<Json>,"auto_confirm"?: boolean,"cancellation_policy"?: NonNullable<Json>,"created_at"?: string,"description"?: string | null,"enabled_payment_methods"?: (string)[],"max_lead_days"?: number,"min_lead_minutes"?: number,"pending_hold_minutes"?: number,"reschedule_policy"?: NonNullable<Json>,"slot_granularity_minutes"?: number,"updated_at"?: string,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "address"?: NonNullable<Json>,"auto_confirm"?: boolean,"cancellation_policy"?: NonNullable<Json>,"created_at"?: string,"description"?: string | null,"enabled_payment_methods"?: (string)[],"max_lead_days"?: number,"min_lead_minutes"?: number,"pending_hold_minutes"?: number,"reschedule_policy"?: NonNullable<Json>,"slot_granularity_minutes"?: number,"updated_at"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_settings_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: true
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"legal_acceptances": {
                  Row: {
                    "accepted_at": string,"id": string,"legal_document_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"id"?: string,"legal_document_id": string,"user_id": string
                  }
                  Update: {
                    "accepted_at"?: string,"id"?: string,"legal_document_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "legal_acceptances_legal_document_id_fkey"
      columns: ["legal_document_id"]
isOneToOne: false
      referencedRelation: "legal_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"legal_documents": {
                  Row: {
                    "content_path": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["legal_document_kind"],"locale": string,"published_at": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_path": string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["legal_document_kind"],"locale": string,"published_at"?: string,"version": string
                  }
                  Update: {
                    "content_path"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["legal_document_kind"],"locale"?: string,"published_at"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"onboarding_progress": {
                  Row: {
                    "completed_at": string | null,"completed_steps": (Database["public"]['Enums']["onboarding_step"])[],"created_at": string,"current_step": Database["public"]['Enums']["onboarding_step"],"skipped_steps": (Database["public"]['Enums']["onboarding_step"])[],"step_data": NonNullable<Json>,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"completed_steps"?: (Database["public"]['Enums']["onboarding_step"])[],"created_at"?: string,"current_step"?: Database["public"]['Enums']["onboarding_step"],"skipped_steps"?: (Database["public"]['Enums']["onboarding_step"])[],"step_data"?: NonNullable<Json>,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"completed_steps"?: (Database["public"]['Enums']["onboarding_step"])[],"created_at"?: string,"current_step"?: Database["public"]['Enums']["onboarding_step"],"skipped_steps"?: (Database["public"]['Enums']["onboarding_step"])[],"step_data"?: NonNullable<Json>,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "onboarding_progress_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: true
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"privacy_requests": {
                  Row: {
                    "cancelled_at": string | null,"client_id": string | null,"completed_at": string | null,"created_at": string,"due_at": string | null,"id": string,"metadata": NonNullable<Json>,"requested_via": string,"status": Database["public"]['Enums']["privacy_request_status"],"subject_type": Database["public"]['Enums']["privacy_request_subject"],"type": Database["public"]['Enums']["privacy_request_type"],"updated_at": string,"user_id": string | null,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"client_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"metadata"?: NonNullable<Json>,"requested_via"?: string,"status"?: Database["public"]['Enums']["privacy_request_status"],"subject_type": Database["public"]['Enums']["privacy_request_subject"],"type": Database["public"]['Enums']["privacy_request_type"],"updated_at"?: string,"user_id"?: string | null,"workspace_id"?: string | null
                  }
                  Update: {
                    "cancelled_at"?: string | null,"client_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"metadata"?: NonNullable<Json>,"requested_via"?: string,"status"?: Database["public"]['Enums']["privacy_request_status"],"subject_type"?: Database["public"]['Enums']["privacy_request_subject"],"type"?: Database["public"]['Enums']["privacy_request_type"],"updated_at"?: string,"user_id"?: string | null,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "privacy_requests_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"platform_role": Database["public"]['Enums']["platform_role"] | null,"ui_locale": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"platform_role"?: Database["public"]['Enums']["platform_role"] | null,"ui_locale"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"platform_role"?: Database["public"]['Enums']["platform_role"] | null,"ui_locale"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"role": Database["public"]['Enums']["member_role"],"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "country_code": string,"created_at": string,"currency": string,"deleted_at": string | null,"id": string,"locale": string,"name": string,"slug": string,"status": Database["public"]['Enums']["workspace_status"],"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code": string,"created_at"?: string,"currency": string,"deleted_at"?: string | null,"id"?: string,"locale": string,"name": string,"slug": string,"status"?: Database["public"]['Enums']["workspace_status"],"timezone": string,"updated_at"?: string
                  }
                  Update: {
                    "country_code"?: string,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"id"?: string,"locale"?: string,"name"?: string,"slug"?: string,"status"?: Database["public"]['Enums']["workspace_status"],"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "can_write_workspace":
{ Args: { "ws": string }; Returns: boolean
                           },
"cancel_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: {
              "cancelled_at": string | null,
"client_id": string | null,
"completed_at": string | null,
"created_at": string,
"due_at": string | null,
"id": string,
"metadata": NonNullable<Json>,
"requested_via": string,
"status": Database["public"]['Enums']["privacy_request_status"],
"subject_type": Database["public"]['Enums']["privacy_request_subject"],
"type": Database["public"]['Enums']["privacy_request_type"],
"updated_at": string,
"user_id": string | null,
"workspace_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "privacy_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"complete_onboarding_step":
{ Args: { "p_skip"?: boolean,"p_step": Database["public"]['Enums']["onboarding_step"],"p_workspace_id": string }; Returns: {
              "completed_at": string | null,
"completed_steps": (Database["public"]['Enums']["onboarding_step"])[],
"created_at": string,
"current_step": Database["public"]['Enums']["onboarding_step"],
"skipped_steps": (Database["public"]['Enums']["onboarding_step"])[],
"step_data": NonNullable<Json>,
"updated_at": string,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "onboarding_progress"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_workspace":
{ Args: { "p_country_code": string,"p_currency": string,"p_description"?: string,"p_locale": string,"p_name": string,"p_timezone": string }; Returns: string
                           },
"has_workspace_role":
{ Args: { "required": Database["public"]['Enums']["member_role"],"ws": string }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_workspace_member":
{ Args: { "ws": string }; Returns: boolean
                           },
"next_onboarding_step":
{ Args: { "p_completed": (Database["public"]['Enums']["onboarding_step"])[],"p_skipped": (Database["public"]['Enums']["onboarding_step"])[] }; Returns: Database["public"]['Enums']["onboarding_step"]
                           },
"purge_due_account_deletions":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"request_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: {
              "cancelled_at": string | null,
"client_id": string | null,
"completed_at": string | null,
"created_at": string,
"due_at": string | null,
"id": string,
"metadata": NonNullable<Json>,
"requested_via": string,
"status": Database["public"]['Enums']["privacy_request_status"],
"subject_type": Database["public"]['Enums']["privacy_request_subject"],
"type": Database["public"]['Enums']["privacy_request_type"],
"updated_at": string,
"user_id": string | null,
"workspace_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "privacy_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_availability_rules":
{ Args: { "p_rules": Json,"p_workspace_id": string }; Returns: number
                           },
"write_audit_log":
{ Args: { "p_action": string,"p_actor_id": string,"p_actor_type": Database["public"]['Enums']["audit_actor_type"],"p_metadata"?: Json,"p_target_id": string,"p_target_type": string,"p_workspace_id": string }; Returns: string
                           }
          }
          Enums: {
            "audit_actor_type": "user"|"platform_admin"|"system"|"ai","legal_document_kind": "terms"|"privacy","member_role": "workspace_owner","onboarding_step": "personal_info"|"business_info"|"regional_settings"|"services"|"working_hours"|"appointment_rules"|"ai_assistant"|"channels"|"automations"|"subscription"|"test_conversation"|"activation","platform_role": "platform_admin","privacy_request_status": "received"|"verifying"|"in_progress"|"completed"|"rejected"|"cancelled","privacy_request_subject": "account"|"client","privacy_request_type": "export"|"correction"|"deletion","workspace_status": "onboarding"|"active"|"suspended"|"pending_deletion"|"deleted"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "audit_actor_type": ["user", "platform_admin", "system", "ai"],"legal_document_kind": ["terms", "privacy"],"member_role": ["workspace_owner"],"onboarding_step": ["personal_info", "business_info", "regional_settings", "services", "working_hours", "appointment_rules", "ai_assistant", "channels", "automations", "subscription", "test_conversation", "activation"],"platform_role": ["platform_admin"],"privacy_request_status": ["received", "verifying", "in_progress", "completed", "rejected", "cancelled"],"privacy_request_subject": ["account", "client"],"privacy_request_type": ["export", "correction", "deletion"],"workspace_status": ["onboarding", "active", "suspended", "pending_deletion", "deleted"]
          }
        }
} as const
