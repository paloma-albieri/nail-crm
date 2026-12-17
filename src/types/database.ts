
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
            "appointment_items": {
                  Row: {
                    "addon_id": string | null,"appointment_id": string,"buffer_minutes": number,"duration_minutes": number,"id": string,"item_type": Database["public"]['Enums']["item_type"],"name_snapshot": NonNullable<Json>,"position": number,"price_minor": number | null,"service_id": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "addon_id"?: string | null,"appointment_id": string,"buffer_minutes"?: number,"duration_minutes": number,"id"?: string,"item_type": Database["public"]['Enums']["item_type"],"name_snapshot": NonNullable<Json>,"position": number,"price_minor"?: number | null,"service_id"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "addon_id"?: string | null,"appointment_id"?: string,"buffer_minutes"?: number,"duration_minutes"?: number,"id"?: string,"item_type"?: Database["public"]['Enums']["item_type"],"name_snapshot"?: NonNullable<Json>,"position"?: number,"price_minor"?: number | null,"service_id"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_items_addon_fk"
      columns: ["workspace_id","addon_id"]
isOneToOne: false
      referencedRelation: "service_addons"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "appointment_items_appointment_fk"
      columns: ["workspace_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "appointment_items_service_fk"
      columns: ["workspace_id","service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"appointment_status_history": {
                  Row: {
                    "actor_id": string | null,"actor_type": Database["public"]['Enums']["status_actor"],"appointment_id": string,"from_status": Database["public"]['Enums']["appointment_status"] | null,"id": string,"occurred_at": string,"reason": string | null,"to_status": Database["public"]['Enums']["appointment_status"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_type": Database["public"]['Enums']["status_actor"],"appointment_id": string,"from_status"?: Database["public"]['Enums']["appointment_status"] | null,"id"?: string,"occurred_at"?: string,"reason"?: string | null,"to_status": Database["public"]['Enums']["appointment_status"],"workspace_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_type"?: Database["public"]['Enums']["status_actor"],"appointment_id"?: string,"from_status"?: Database["public"]['Enums']["appointment_status"] | null,"id"?: string,"occurred_at"?: string,"reason"?: string | null,"to_status"?: Database["public"]['Enums']["appointment_status"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_status_history_appointment_fk"
      columns: ["workspace_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "attendance_status": Database["public"]['Enums']["attendance_status"],"blocked_until": string,"blocks_time": boolean | null,"buffer_minutes": number,"cancel_reason": string | null,"client_id": string,"created_at": string,"created_by": string | null,"currency": string,"end_at": string,"hold_expires_at": string | null,"id": string,"idempotency_key": string,"notes": string | null,"price_is_estimate": boolean,"rescheduled_from_id": string | null,"slot": unknown,"source": Database["public"]['Enums']["appointment_source"],"start_at": string,"status": Database["public"]['Enums']["appointment_status"],"total_duration_minutes": number,"total_price_minor": number | null,"updated_at": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendance_status"?: Database["public"]['Enums']["attendance_status"],"blocked_until": string,"blocks_time"?: never,"buffer_minutes"?: number,"cancel_reason"?: string | null,"client_id": string,"created_at"?: string,"created_by"?: string | null,"currency": string,"end_at": string,"hold_expires_at"?: string | null,"id"?: string,"idempotency_key": string,"notes"?: string | null,"price_is_estimate"?: boolean,"rescheduled_from_id"?: string | null,"slot"?: never,"source": Database["public"]['Enums']["appointment_source"],"start_at": string,"status": Database["public"]['Enums']["appointment_status"],"total_duration_minutes": number,"total_price_minor"?: number | null,"updated_at"?: string,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "attendance_status"?: Database["public"]['Enums']["attendance_status"],"blocked_until"?: string,"blocks_time"?: never,"buffer_minutes"?: number,"cancel_reason"?: string | null,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"end_at"?: string,"hold_expires_at"?: string | null,"id"?: string,"idempotency_key"?: string,"notes"?: string | null,"price_is_estimate"?: boolean,"rescheduled_from_id"?: string | null,"slot"?: never,"source"?: Database["public"]['Enums']["appointment_source"],"start_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"total_duration_minutes"?: number,"total_price_minor"?: number | null,"updated_at"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_client_fk"
      columns: ["workspace_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "appointments_rescheduled_from_fk"
      columns: ["workspace_id","rescheduled_from_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "appointments_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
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
                },"calendar_blocks": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["block_kind"],"period": unknown,"reason": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["block_kind"],"period": unknown,"reason"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["block_kind"],"period"?: unknown,"reason"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_blocks_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"client_duplicate_dismissals": {
                  Row: {
                    "client_a": string,"client_b": string,"created_at": string,"dismissed_by": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_a": string,"client_b": string,"created_at"?: string,"dismissed_by"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "client_a"?: string,"client_b"?: string,"created_at"?: string,"dismissed_by"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_duplicate_dismissals_workspace_id_client_a_fkey"
      columns: ["workspace_id","client_a"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_duplicate_dismissals_workspace_id_client_b_fkey"
      columns: ["workspace_id","client_b"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_duplicate_dismissals_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"client_identities": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_type"],"channel_connection_id": string | null,"client_id": string,"created_at": string,"display_name": string | null,"external_user_id": string,"id": string,"linked_at": string,"linked_by": string | null,"updated_at": string,"verification_status": Database["public"]['Enums']["identity_verification"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_type"],"channel_connection_id"?: string | null,"client_id": string,"created_at"?: string,"display_name"?: string | null,"external_user_id": string,"id"?: string,"linked_at"?: string,"linked_by"?: string | null,"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["identity_verification"],"workspace_id": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_type"],"channel_connection_id"?: string | null,"client_id"?: string,"created_at"?: string,"display_name"?: string | null,"external_user_id"?: string,"id"?: string,"linked_at"?: string,"linked_by"?: string | null,"updated_at"?: string,"verification_status"?: Database["public"]['Enums']["identity_verification"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_identities_client_fk"
      columns: ["workspace_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_identities_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"client_memory": {
                  Row: {
                    "approval_status": Database["public"]['Enums']["memory_approval_status"],"category": Database["public"]['Enums']["memory_category"],"client_id": string,"confidence": number | null,"content": string | null,"created_at": string,"created_by": string | null,"evidence_message_id": string | null,"expires_at": string | null,"id": string,"last_confirmed_at": string | null,"locale": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"source": Database["public"]['Enums']["memory_source"],"structured_value": Json | null,"supersedes_id": string | null,"title": string,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["memory_visibility"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_status": Database["public"]['Enums']["memory_approval_status"],"category": Database["public"]['Enums']["memory_category"],"client_id": string,"confidence"?: number | null,"content"?: string | null,"created_at"?: string,"created_by"?: string | null,"evidence_message_id"?: string | null,"expires_at"?: string | null,"id"?: string,"last_confirmed_at"?: string | null,"locale"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"source": Database["public"]['Enums']["memory_source"],"structured_value"?: Json | null,"supersedes_id"?: string | null,"title": string,"updated_at"?: string,"version"?: number,"visibility": Database["public"]['Enums']["memory_visibility"],"workspace_id": string
                  }
                  Update: {
                    "approval_status"?: Database["public"]['Enums']["memory_approval_status"],"category"?: Database["public"]['Enums']["memory_category"],"client_id"?: string,"confidence"?: number | null,"content"?: string | null,"created_at"?: string,"created_by"?: string | null,"evidence_message_id"?: string | null,"expires_at"?: string | null,"id"?: string,"last_confirmed_at"?: string | null,"locale"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"source"?: Database["public"]['Enums']["memory_source"],"structured_value"?: Json | null,"supersedes_id"?: string | null,"title"?: string,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["memory_visibility"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_memory_client_fk"
      columns: ["workspace_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_memory_supersedes_fk"
      columns: ["workspace_id","supersedes_id"]
isOneToOne: false
      referencedRelation: "client_memory"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_memory_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"client_memory_restricted": {
                  Row: {
                    "content": string,"memory_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"memory_id": string,"workspace_id": string
                  }
                  Update: {
                    "content"?: string,"memory_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_memory_restricted_memory_fk"
      columns: ["workspace_id","memory_id"]
isOneToOne: false
      referencedRelation: "client_memory"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"client_merge_events": {
                  Row: {
                    "created_at": string,"id": string,"performed_by": string | null,"reverted_at": string | null,"reverted_by": string | null,"snapshot": NonNullable<Json>,"source_client_id": string,"target_client_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"performed_by"?: string | null,"reverted_at"?: string | null,"reverted_by"?: string | null,"snapshot": NonNullable<Json>,"source_client_id": string,"target_client_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"performed_by"?: string | null,"reverted_at"?: string | null,"reverted_by"?: string | null,"snapshot"?: NonNullable<Json>,"source_client_id"?: string,"target_client_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_merge_events_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_merge_events_workspace_id_source_client_id_fkey"
      columns: ["workspace_id","source_client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "client_merge_events_workspace_id_target_client_id_fkey"
      columns: ["workspace_id","target_client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "birth_date": string | null,"created_at": string,"deleted_at": string | null,"email": string | null,"extra_minutes_default": number,"first_visit_on": string | null,"full_name": string,"id": string,"merged_into_client_id": string | null,"next_recommended_visit_on": string | null,"phone_e164": string | null,"preferred_locale": string | null,"preferred_name": string | null,"updated_at": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_date"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"extra_minutes_default"?: number,"first_visit_on"?: string | null,"full_name": string,"id"?: string,"merged_into_client_id"?: string | null,"next_recommended_visit_on"?: string | null,"phone_e164"?: string | null,"preferred_locale"?: string | null,"preferred_name"?: string | null,"updated_at"?: string,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "birth_date"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"extra_minutes_default"?: number,"first_visit_on"?: string | null,"full_name"?: string,"id"?: string,"merged_into_client_id"?: string | null,"next_recommended_visit_on"?: string | null,"phone_e164"?: string | null,"preferred_locale"?: string | null,"preferred_name"?: string | null,"updated_at"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_merged_into_fk"
      columns: ["workspace_id","merged_into_client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "clients_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"consent_records": {
                  Row: {
                    "client_id": string,"evidence": NonNullable<Json>,"granted": boolean,"id": string,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_at": string,"recorded_by": string | null,"source": Database["public"]['Enums']["consent_source"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"evidence"?: NonNullable<Json>,"granted": boolean,"id"?: string,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_at"?: string,"recorded_by"?: string | null,"source": Database["public"]['Enums']["consent_source"],"workspace_id": string
                  }
                  Update: {
                    "client_id"?: string,"evidence"?: NonNullable<Json>,"granted"?: boolean,"id"?: string,"purpose"?: Database["public"]['Enums']["consent_purpose"],"recorded_at"?: string,"recorded_by"?: string | null,"source"?: Database["public"]['Enums']["consent_source"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_records_client_fk"
      columns: ["workspace_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "consent_records_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"domain_events": {
                  Row: {
                    "aggregate_id": string,"aggregate_type": string,"id": string,"occurred_at": string,"payload": NonNullable<Json>,"processed_at": string | null,"type": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aggregate_id": string,"aggregate_type": string,"id"?: string,"occurred_at"?: string,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"type": string,"workspace_id": string
                  }
                  Update: {
                    "aggregate_id"?: string,"aggregate_type"?: string,"id"?: string,"occurred_at"?: string,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"type"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "domain_events_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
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
                },"service_addon_links": {
                  Row: {
                    "addon_id": string,"service_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "addon_id": string,"service_id": string,"workspace_id": string
                  }
                  Update: {
                    "addon_id"?: string,"service_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_addon_links_workspace_id_addon_id_fkey"
      columns: ["workspace_id","addon_id"]
isOneToOne: false
      referencedRelation: "service_addons"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "service_addon_links_workspace_id_service_id_fkey"
      columns: ["workspace_id","service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"service_addons": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"currency": string,"duration_minutes": number,"id": string,"is_active": boolean,"name": NonNullable<Json>,"position": number,"price_minor": number,"updated_at": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"currency": string,"duration_minutes": number,"id"?: string,"is_active"?: boolean,"name": NonNullable<Json>,"position"?: number,"price_minor": number,"updated_at"?: string,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"currency"?: string,"duration_minutes"?: number,"id"?: string,"is_active"?: boolean,"name"?: NonNullable<Json>,"position"?: number,"price_minor"?: number,"updated_at"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_addons_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "archived_at": string | null,"buffer_minutes": number,"created_at": string,"currency": string,"description": Json | null,"duration_minutes": number,"id": string,"is_active": boolean,"maintenance_interval_days": number | null,"name": NonNullable<Json>,"position": number,"price_minor": number | null,"requires_manual_quote": boolean,"updated_at": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"buffer_minutes"?: number,"created_at"?: string,"currency": string,"description"?: Json | null,"duration_minutes": number,"id"?: string,"is_active"?: boolean,"maintenance_interval_days"?: number | null,"name": NonNullable<Json>,"position"?: number,"price_minor"?: number | null,"requires_manual_quote"?: boolean,"updated_at"?: string,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"buffer_minutes"?: number,"created_at"?: string,"currency"?: string,"description"?: Json | null,"duration_minutes"?: number,"id"?: string,"is_active"?: boolean,"maintenance_interval_days"?: number | null,"name"?: NonNullable<Json>,"position"?: number,"price_minor"?: number | null,"requires_manual_quote"?: boolean,"updated_at"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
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
            "current_consents": {
                  Row: {
                    "client_id": string,"granted": boolean,"purpose": Database["public"]['Enums']["consent_purpose"],"recorded_at": string,"source": Database["public"]['Enums']["consent_source"],"workspace_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "consent_records_client_fk"
      columns: ["workspace_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "consent_records_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "_book_appointment":
{ Args: { "p_actor_id": string,"p_actor_type": Database["public"]['Enums']["status_actor"],"p_addon_ids": (string)[],"p_client_id": string,"p_idempotency_key": string,"p_notes": string,"p_override": boolean,"p_rescheduled_from": string,"p_service_ids": (string)[],"p_source": Database["public"]['Enums']["appointment_source"],"p_start_at": string,"p_status": Database["public"]['Enums']["appointment_status"],"p_workspace_id": string }; Returns: {
              "attendance_status": Database["public"]['Enums']["attendance_status"],
"blocked_until": string,
"blocks_time": boolean | null,
"buffer_minutes": number,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"end_at": string,
"hold_expires_at": string | null,
"id": string,
"idempotency_key": string,
"notes": string | null,
"price_is_estimate": boolean,
"rescheduled_from_id": string | null,
"slot": unknown,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string,
"version": number,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"_expire_holds":
{ Args: { "p_range": unknown,"p_workspace_id": string }; Returns: number
                           },
"_fail":
{ Args: { "p_hint": string,"p_message"?: string }; Returns: undefined
                           },
"appointment_transition_allowed":
{ Args: { "p_from": Database["public"]['Enums']["appointment_status"],"p_to": Database["public"]['Enums']["appointment_status"] }; Returns: boolean
                           },
"archive_client_memory":
{ Args: { "p_memory_id": string }; Returns: {
              "approval_status": Database["public"]['Enums']["memory_approval_status"],
"category": Database["public"]['Enums']["memory_category"],
"client_id": string,
"confidence": number | null,
"content": string | null,
"created_at": string,
"created_by": string | null,
"evidence_message_id": string | null,
"expires_at": string | null,
"id": string,
"last_confirmed_at": string | null,
"locale": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"source": Database["public"]['Enums']["memory_source"],
"structured_value": Json | null,
"supersedes_id": string | null,
"title": string,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["memory_visibility"],
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_memory"
        isOneToOne: true
        isSetofReturn: false
      } },
"book_appointment":
{ Args: { "p_addon_ids": (string)[],"p_client_id": string,"p_idempotency_key": string,"p_notes"?: string,"p_override"?: boolean,"p_service_ids": (string)[],"p_start_at": string,"p_status"?: Database["public"]['Enums']["appointment_status"],"p_workspace_id": string }; Returns: {
              "attendance_status": Database["public"]['Enums']["attendance_status"],
"blocked_until": string,
"blocks_time": boolean | null,
"buffer_minutes": number,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"end_at": string,
"hold_expires_at": string | null,
"id": string,
"idempotency_key": string,
"notes": string | null,
"price_is_estimate": boolean,
"rescheduled_from_id": string | null,
"slot": unknown,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string,
"version": number,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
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
"client_operational_rules":
{ Args: { "p_client_id": string,"p_workspace_id": string }; Returns: Json[]
                           },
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
"create_calendar_block":
{ Args: { "p_end_at": string,"p_kind": Database["public"]['Enums']["block_kind"],"p_reason"?: string,"p_start_at": string,"p_workspace_id": string }; Returns: {
              "created_at": string,
"id": string,
"kind": Database["public"]['Enums']["block_kind"],
"period": unknown,
"reason": string | null,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "calendar_blocks"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_workspace":
{ Args: { "p_country_code": string,"p_currency": string,"p_description"?: string,"p_locale": string,"p_name": string,"p_timezone": string }; Returns: string
                           },
"erase_client":
{ Args: { "p_client_id": string }; Returns: undefined
                           },
"expire_stale_holds":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"export_client_data":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"find_client_duplicates":
{ Args: { "p_workspace_id": string }; Returns: {
              "client_a": string,"client_b": string,"reason": string,"score": number
            }[]
                           },
"has_consent":
{ Args: { "p_client_id": string,"p_purpose": Database["public"]['Enums']["consent_purpose"],"p_workspace_id": string }; Returns: boolean
                           },
"has_workspace_role":
{ Args: { "required": Database["public"]['Enums']["member_role"],"ws": string }; Returns: boolean
                           },
"is_localized_text":
{ Args: { "max_len": number,"value": Json }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_valid_operational_rule":
{ Args: { "v": Json }; Returns: boolean
                           },
"is_workspace_member":
{ Args: { "ws": string }; Returns: boolean
                           },
"merge_clients":
{ Args: { "p_source_client_id": string,"p_target_client_id": string }; Returns: {
              "created_at": string,
"id": string,
"performed_by": string | null,
"reverted_at": string | null,
"reverted_by": string | null,
"snapshot": NonNullable<Json>,
"source_client_id": string,
"target_client_id": string,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_merge_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"next_onboarding_step":
{ Args: { "p_completed": (Database["public"]['Enums']["onboarding_step"])[],"p_skipped": (Database["public"]['Enums']["onboarding_step"])[] }; Returns: Database["public"]['Enums']["onboarding_step"]
                           },
"purge_due_account_deletions":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_consent":
{ Args: { "p_client_id": string,"p_granted": boolean,"p_note"?: string,"p_purpose": Database["public"]['Enums']["consent_purpose"] }; Returns: {
              "client_id": string,
"evidence": NonNullable<Json>,
"granted": boolean,
"id": string,
"purpose": Database["public"]['Enums']["consent_purpose"],
"recorded_at": string,
"recorded_by": string | null,
"source": Database["public"]['Enums']["consent_source"],
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "consent_records"
        isOneToOne: true
        isSetofReturn: false
      } },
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
"reschedule_appointment":
{ Args: { "p_appointment_id": string,"p_expected_version": number,"p_idempotency_key": string,"p_new_start_at": string,"p_override"?: boolean }; Returns: {
              "attendance_status": Database["public"]['Enums']["attendance_status"],
"blocked_until": string,
"blocks_time": boolean | null,
"buffer_minutes": number,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"end_at": string,
"hold_expires_at": string | null,
"id": string,
"idempotency_key": string,
"notes": string | null,
"price_is_estimate": boolean,
"rescheduled_from_id": string | null,
"slot": unknown,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string,
"version": number,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"reveal_restricted_memory":
{ Args: { "p_memory_id": string }; Returns: string
                           },
"revert_client_merge":
{ Args: { "p_event_id": string }; Returns: {
              "created_at": string,
"id": string,
"performed_by": string | null,
"reverted_at": string | null,
"reverted_by": string | null,
"snapshot": NonNullable<Json>,
"source_client_id": string,
"target_client_id": string,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_merge_events"
        isOneToOne: true
        isSetofReturn: false
      } },
"review_client_memory":
{ Args: { "p_approve": boolean,"p_content"?: string,"p_memory_id": string,"p_title"?: string }; Returns: {
              "approval_status": Database["public"]['Enums']["memory_approval_status"],
"category": Database["public"]['Enums']["memory_category"],
"client_id": string,
"confidence": number | null,
"content": string | null,
"created_at": string,
"created_by": string | null,
"evidence_message_id": string | null,
"expires_at": string | null,
"id": string,
"last_confirmed_at": string | null,
"locale": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"source": Database["public"]['Enums']["memory_source"],
"structured_value": Json | null,
"supersedes_id": string | null,
"title": string,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["memory_visibility"],
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_memory"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_client_memory":
{ Args: { "p_category": Database["public"]['Enums']["memory_category"],"p_client_id": string,"p_content": string,"p_expected_version"?: number,"p_expires_at"?: string,"p_memory_id": string,"p_structured_value"?: Json,"p_title": string,"p_visibility": Database["public"]['Enums']["memory_visibility"] }; Returns: {
              "approval_status": Database["public"]['Enums']["memory_approval_status"],
"category": Database["public"]['Enums']["memory_category"],
"client_id": string,
"confidence": number | null,
"content": string | null,
"created_at": string,
"created_by": string | null,
"evidence_message_id": string | null,
"expires_at": string | null,
"id": string,
"last_confirmed_at": string | null,
"locale": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"source": Database["public"]['Enums']["memory_source"],
"structured_value": Json | null,
"supersedes_id": string | null,
"title": string,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["memory_visibility"],
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_memory"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_availability_rules":
{ Args: { "p_rules": Json,"p_workspace_id": string }; Returns: number
                           },
"transition_appointment":
{ Args: { "p_appointment_id": string,"p_expected_version": number,"p_reason"?: string,"p_to": Database["public"]['Enums']["appointment_status"] }; Returns: {
              "attendance_status": Database["public"]['Enums']["attendance_status"],
"blocked_until": string,
"blocks_time": boolean | null,
"buffer_minutes": number,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"end_at": string,
"hold_expires_at": string | null,
"id": string,
"idempotency_key": string,
"notes": string | null,
"price_is_estimate": boolean,
"rescheduled_from_id": string | null,
"slot": unknown,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string,
"version": number,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"write_audit_log":
{ Args: { "p_action": string,"p_actor_id": string,"p_actor_type": Database["public"]['Enums']["audit_actor_type"],"p_metadata"?: Json,"p_target_id": string,"p_target_type": string,"p_workspace_id": string }; Returns: string
                           }
          }
          Enums: {
            "appointment_source": "professional"|"ai"|"client_link"|"import","appointment_status": "requested"|"pending_approval"|"confirmed"|"completed"|"cancelled"|"no_show"|"rejected"|"expired","attendance_status": "not_requested"|"requested"|"confirmed"|"declined"|"no_response","audit_actor_type": "user"|"platform_admin"|"system"|"ai","block_kind": "holiday"|"day_off"|"break"|"manual","channel_type": "whatsapp"|"instagram"|"line"|"sandbox","consent_purpose": "messaging_transactional"|"messaging_marketing"|"ai_processing"|"photo_storage"|"sensitive_data"|"cross_border_transfer","consent_source": "channel"|"form"|"professional_attested","identity_verification": "unverified"|"channel_verified"|"professional_verified","item_type": "service"|"addon","legal_document_kind": "terms"|"privacy","member_role": "workspace_owner","memory_approval_status": "pending"|"approved"|"rejected"|"archived","memory_category": "aesthetic_preference"|"color_preference"|"shape_preference"|"service_preference"|"schedule_preference"|"communication_preference"|"product_restriction"|"operational_instruction"|"commercial_preference"|"personal_preference"|"administrative_note"|"other","memory_source": "professional"|"client"|"ai_suggestion"|"appointment_history","memory_visibility": "personalization"|"operational"|"private"|"restricted","onboarding_step": "personal_info"|"business_info"|"regional_settings"|"services"|"working_hours"|"appointment_rules"|"ai_assistant"|"channels"|"automations"|"subscription"|"test_conversation"|"activation","platform_role": "platform_admin","privacy_request_status": "received"|"verifying"|"in_progress"|"completed"|"rejected"|"cancelled","privacy_request_subject": "account"|"client","privacy_request_type": "export"|"correction"|"deletion","status_actor": "professional"|"ai"|"system"|"client","workspace_status": "onboarding"|"active"|"suspended"|"pending_deletion"|"deleted"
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
            "appointment_source": ["professional", "ai", "client_link", "import"],"appointment_status": ["requested", "pending_approval", "confirmed", "completed", "cancelled", "no_show", "rejected", "expired"],"attendance_status": ["not_requested", "requested", "confirmed", "declined", "no_response"],"audit_actor_type": ["user", "platform_admin", "system", "ai"],"block_kind": ["holiday", "day_off", "break", "manual"],"channel_type": ["whatsapp", "instagram", "line", "sandbox"],"consent_purpose": ["messaging_transactional", "messaging_marketing", "ai_processing", "photo_storage", "sensitive_data", "cross_border_transfer"],"consent_source": ["channel", "form", "professional_attested"],"identity_verification": ["unverified", "channel_verified", "professional_verified"],"item_type": ["service", "addon"],"legal_document_kind": ["terms", "privacy"],"member_role": ["workspace_owner"],"memory_approval_status": ["pending", "approved", "rejected", "archived"],"memory_category": ["aesthetic_preference", "color_preference", "shape_preference", "service_preference", "schedule_preference", "communication_preference", "product_restriction", "operational_instruction", "commercial_preference", "personal_preference", "administrative_note", "other"],"memory_source": ["professional", "client", "ai_suggestion", "appointment_history"],"memory_visibility": ["personalization", "operational", "private", "restricted"],"onboarding_step": ["personal_info", "business_info", "regional_settings", "services", "working_hours", "appointment_rules", "ai_assistant", "channels", "automations", "subscription", "test_conversation", "activation"],"platform_role": ["platform_admin"],"privacy_request_status": ["received", "verifying", "in_progress", "completed", "rejected", "cancelled"],"privacy_request_subject": ["account", "client"],"privacy_request_type": ["export", "correction", "deletion"],"status_actor": ["professional", "ai", "system", "client"],"workspace_status": ["onboarding", "active", "suspended", "pending_deletion", "deleted"]
          }
        }
} as const
