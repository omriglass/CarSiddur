export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      app_secrets: {
        Row: {
          description: string | null
          key: string
          updated_at: string | null
          updated_by: string | null
          value: Json
        }
        Insert: {
          description?: string | null
          key: string
          updated_at?: string | null
          updated_by?: string | null
          value: Json
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string | null
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_secrets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string | null
          updated_by: string | null
          value: Json
        }
        Insert: {
          description?: string | null
          key: string
          updated_at?: string | null
          updated_by?: string | null
          value: Json
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string | null
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_access: {
        Row: {
          created_at: string
          disclaimer_ack_at: string | null
          granted_by: string | null
          hidden: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          disclaimer_ack_at?: string | null
          granted_by?: string | null
          hidden?: boolean
          profile_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          disclaimer_ack_at?: string | null
          granted_by?: string | null
          hidden?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_access_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_access_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_conversations: {
        Row: {
          context: Json | null
          created_at: string
          department_id: string
          diff: Json | null
          ended_at: string | null
          id: string
          outcome: string
          profile_id: string
          result_request_id: string | null
          sent: Json | null
          updated_at: string
        }
        Insert: {
          context?: Json | null
          created_at?: string
          department_id: string
          diff?: Json | null
          ended_at?: string | null
          id?: string
          outcome?: string
          profile_id: string
          result_request_id?: string | null
          sent?: Json | null
          updated_at?: string
        }
        Update: {
          context?: Json | null
          created_at?: string
          department_id?: string
          diff?: Json | null
          ended_at?: string | null
          id?: string
          outcome?: string
          profile_id?: string
          result_request_id?: string | null
          sent?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_conversations_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_conversations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_conversations_result_request_id_fkey"
            columns: ["result_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_conversations_result_request_id_fkey"
            columns: ["result_request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      ask_fix_runs: {
        Row: {
          created_at: string
          created_by: string
          department_id: string
          error: string | null
          flags: string[]
          id: string
          latency_ms: number | null
          model: string | null
          picked: number | null
          picked_plan_id: string | null
          problem: string
          prompt_version: string
          raw_answer: Json | null
          shown: number | null
          source: string
          tool_calls: Json
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          created_by: string
          department_id: string
          error?: string | null
          flags?: string[]
          id?: string
          latency_ms?: number | null
          model?: string | null
          picked?: number | null
          picked_plan_id?: string | null
          problem: string
          prompt_version: string
          raw_answer?: Json | null
          shown?: number | null
          source: string
          tool_calls?: Json
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          created_by?: string
          department_id?: string
          error?: string | null
          flags?: string[]
          id?: string
          latency_ms?: number | null
          model?: string | null
          picked?: number | null
          picked_plan_id?: string | null
          problem?: string
          prompt_version?: string
          raw_answer?: Json | null
          shown?: number | null
          source?: string
          tool_calls?: Json
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_fix_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_fix_runs_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "ask_fix_runs_picked_plan_id_fkey"
            columns: ["picked_plan_id"]
            isOneToOne: false
            referencedRelation: "board_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_turns: {
        Row: {
          conversation_id: string
          created_at: string
          department_id: string
          draft: Json | null
          draft_in: Json | null
          error: string | null
          eval_added_at: string | null
          eval_added_by: string | null
          eval_expect: Json | null
          flags: string[]
          id: string
          latency_ms: number | null
          model: string
          position: number
          profile_id: string
          prompt_version: string
          raw_answer: Json | null
          thumbs_down: boolean
          user_text: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          department_id: string
          draft?: Json | null
          draft_in?: Json | null
          error?: string | null
          eval_added_at?: string | null
          eval_added_by?: string | null
          eval_expect?: Json | null
          flags?: string[]
          id?: string
          latency_ms?: number | null
          model: string
          position: number
          profile_id: string
          prompt_version: string
          raw_answer?: Json | null
          thumbs_down?: boolean
          user_text: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          department_id?: string
          draft?: Json | null
          draft_in?: Json | null
          error?: string | null
          eval_added_at?: string | null
          eval_added_by?: string | null
          eval_expect?: Json | null
          flags?: string[]
          id?: string
          latency_ms?: number | null
          model?: string
          position?: number
          profile_id?: string
          prompt_version?: string
          raw_answer?: Json | null
          thumbs_down?: boolean
          user_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_turns_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ask_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_turns_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_turns_eval_added_by_fkey"
            columns: ["eval_added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_turns_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: Database["public"]["Enums"]["audit_action"]
          actor_id: string | null
          actor_role: Database["public"]["Enums"]["role"] | null
          after: Json | null
          at: string
          before: Json | null
          changed_columns: string[] | null
          department_id: string | null
          id: number
          reason: string | null
          row_id: string
          subject_profile_id: string | null
          table_name: string
          txid: number | null
          week_start: string | null
        }
        Insert: {
          action: Database["public"]["Enums"]["audit_action"]
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          changed_columns?: string[] | null
          department_id?: string | null
          id?: never
          reason?: string | null
          row_id: string
          subject_profile_id?: string | null
          table_name: string
          txid?: number | null
          week_start?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["audit_action"]
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          changed_columns?: string[] | null
          department_id?: string | null
          id?: never
          reason?: string | null
          row_id?: string
          subject_profile_id?: string | null
          table_name?: string
          txid?: number | null
          week_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      board_plans: {
        Row: {
          created_at: string
          created_by: string
          department_id: string
          id: string
          idea: string | null
          source: string
          steps: Json
          summary: Json
          text: string
          txid: number
          undo_txid: number | null
          undone_at: string | null
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          created_by: string
          department_id: string
          id?: string
          idea?: string | null
          source?: string
          steps?: Json
          summary?: Json
          text?: string
          txid: number
          undo_txid?: number | null
          undone_at?: string | null
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          created_by?: string
          department_id?: string
          id?: string
          idea?: string | null
          source?: string
          steps?: Json
          summary?: Json
          text?: string
          txid?: number
          undo_txid?: number | null
          undone_at?: string | null
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_plans_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      board_seen_marks: {
        Row: {
          created_at: string
          department_id: string
          id: string
          profile_id: string
          seen_audit_id: number
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          profile_id: string
          seen_audit_id?: number
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          profile_id?: string
          seen_audit_id?: number
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_seen_marks_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "board_seen_marks_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_access_codes: {
        Row: {
          access_code: string | null
          car_id: string
          created_at: string
          department_id: string
          is_replaced: boolean
          replacement_code: string | null
          replacement_fuel_type:
            | Database["public"]["Enums"]["car_fuel_type"]
            | null
          replacement_plate: string | null
          updated_at: string
        }
        Insert: {
          access_code?: string | null
          car_id: string
          created_at?: string
          department_id: string
          is_replaced?: boolean
          replacement_code?: string | null
          replacement_fuel_type?:
            | Database["public"]["Enums"]["car_fuel_type"]
            | null
          replacement_plate?: string | null
          updated_at?: string
        }
        Update: {
          access_code?: string | null
          car_id?: string
          created_at?: string
          department_id?: string
          is_replaced?: boolean
          replacement_code?: string | null
          replacement_fuel_type?:
            | Database["public"]["Enums"]["car_fuel_type"]
            | null
          replacement_plate?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_access_codes_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: true
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_access_codes_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: true
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_access_codes_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_care_events: {
        Row: {
          car_id: string
          created_at: string
          department_id: string
          id: string
          kind: Database["public"]["Enums"]["car_care_kind"]
          note: string | null
          reported_by: string
          tire_pressure_front_psi: number | null
          tire_pressure_rear_psi: number | null
          tires: Json | null
          updated_at: string
        }
        Insert: {
          car_id: string
          created_at?: string
          department_id: string
          id?: string
          kind: Database["public"]["Enums"]["car_care_kind"]
          note?: string | null
          reported_by: string
          tire_pressure_front_psi?: number | null
          tire_pressure_rear_psi?: number | null
          tires?: Json | null
          updated_at?: string
        }
        Update: {
          car_id?: string
          created_at?: string
          department_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["car_care_kind"]
          note?: string | null
          reported_by?: string
          tire_pressure_front_psi?: number | null
          tire_pressure_rear_psi?: number | null
          tires?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_care_events_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_care_events_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_care_events_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_care_events_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_checklist_answers: {
        Row: {
          answer_bool: boolean | null
          answer_date: string | null
          answer_number: number | null
          car_id: string
          checklist_id: string
          created_at: string
          department_id: string
          id: string
          item_id: string | null
          kind: Database["public"]["Enums"]["car_checklist_item_kind"]
          label: string
          note: string | null
          outcome: string
          position: number
          required: boolean
          updated_at: string
        }
        Insert: {
          answer_bool?: boolean | null
          answer_date?: string | null
          answer_number?: number | null
          car_id: string
          checklist_id: string
          created_at?: string
          department_id: string
          id?: string
          item_id?: string | null
          kind: Database["public"]["Enums"]["car_checklist_item_kind"]
          label: string
          note?: string | null
          outcome: string
          position: number
          required: boolean
          updated_at?: string
        }
        Update: {
          answer_bool?: boolean | null
          answer_date?: string | null
          answer_number?: number | null
          car_id?: string
          checklist_id?: string
          created_at?: string
          department_id?: string
          id?: string
          item_id?: string | null
          kind?: Database["public"]["Enums"]["car_checklist_item_kind"]
          label?: string
          note?: string | null
          outcome?: string
          position?: number
          required?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_checklist_answers_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_checklist_answers_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_answers_checklist_id_fkey"
            columns: ["checklist_id"]
            isOneToOne: false
            referencedRelation: "car_checklist_status"
            referencedColumns: ["checklist_id"]
          },
          {
            foreignKeyName: "car_checklist_answers_checklist_id_fkey"
            columns: ["checklist_id"]
            isOneToOne: false
            referencedRelation: "car_checklists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_answers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_answers_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "car_checklist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      car_checklist_date_reminders: {
        Row: {
          car_id: string
          date_value: string
          department_id: string
          item_id: string
          sent_at: string
        }
        Insert: {
          car_id: string
          date_value: string
          department_id: string
          item_id: string
          sent_at?: string
        }
        Update: {
          car_id?: string
          date_value?: string
          department_id?: string
          item_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_checklist_date_reminders_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_checklist_date_reminders_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_date_reminders_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_date_reminders_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "car_checklist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      car_checklist_items: {
        Row: {
          active: boolean
          created_at: string
          department_id: string
          id: string
          kind: Database["public"]["Enums"]["car_checklist_item_kind"]
          label: string
          position: number
          remind_days_before: number | null
          required: boolean
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          department_id: string
          id?: string
          kind: Database["public"]["Enums"]["car_checklist_item_kind"]
          label: string
          position?: number
          remind_days_before?: number | null
          required?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["car_checklist_item_kind"]
          label?: string
          position?: number
          remind_days_before?: number | null
          required?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_checklist_items_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_checklist_prompts: {
        Row: {
          car_id: string
          created_at: string
          department_id: string
          done_at: string | null
          profile_id: string
          requested_at: string
          updated_at: string
        }
        Insert: {
          car_id: string
          created_at?: string
          department_id: string
          done_at?: string | null
          profile_id: string
          requested_at?: string
          updated_at?: string
        }
        Update: {
          car_id?: string
          created_at?: string
          department_id?: string
          done_at?: string | null
          profile_id?: string
          requested_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_checklist_prompts_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: true
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_checklist_prompts_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: true
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_prompts_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklist_prompts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_checklists: {
        Row: {
          car_id: string
          completed_at: string
          completed_by: string
          created_at: string
          department_id: string
          failures: Json
          green: boolean
          id: string
          updated_at: string
        }
        Insert: {
          car_id: string
          completed_at?: string
          completed_by: string
          created_at?: string
          department_id: string
          failures?: Json
          green: boolean
          id?: string
          updated_at?: string
        }
        Update: {
          car_id?: string
          completed_at?: string
          completed_by?: string
          created_at?: string
          department_id?: string
          failures?: Json
          green?: boolean
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_checklists_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_checklists_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklists_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklists_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_guide_topics: {
        Row: {
          active: boolean
          created_at: string
          department_id: string
          id: string
          position: number
          required: boolean
          title: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          department_id: string
          id?: string
          position?: number
          required?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department_id?: string
          id?: string
          position?: number
          required?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_guide_topics_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_guides: {
        Row: {
          car_id: string
          created_at: string
          department_id: string
          id: string
          steps: Json
          title: string
          topic_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          car_id: string
          created_at?: string
          department_id: string
          id?: string
          steps: Json
          title: string
          topic_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          car_id?: string
          created_at?: string
          department_id?: string
          id?: string
          steps?: Json
          title?: string
          topic_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "car_guides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_guides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_guides_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_guides_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["topic_id"]
          },
          {
            foreignKeyName: "car_guides_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "car_guide_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_guides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_issues: {
        Row: {
          car_id: string
          category: Database["public"]["Enums"]["car_issue_category"] | null
          created_at: string
          department_id: string
          description: string
          id: string
          is_unsafe: boolean
          photo_path: string | null
          reported_by: string
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["car_issue_status"]
        }
        Insert: {
          car_id: string
          category?: Database["public"]["Enums"]["car_issue_category"] | null
          created_at?: string
          department_id: string
          description: string
          id?: string
          is_unsafe?: boolean
          photo_path?: string | null
          reported_by: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["car_issue_status"]
        }
        Update: {
          car_id?: string
          category?: Database["public"]["Enums"]["car_issue_category"] | null
          created_at?: string
          department_id?: string
          description?: string
          id?: string
          is_unsafe?: boolean
          photo_path?: string | null
          reported_by?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["car_issue_status"]
        }
        Relationships: [
          {
            foreignKeyName: "car_issues_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_issues_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_issues_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_issues_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_issues_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_maintenance_blocks: {
        Row: {
          car_id: string
          created_at: string
          created_by: string
          department_id: string
          ends_at: string
          id: string
          reason: string
          starts_at: string
        }
        Insert: {
          car_id: string
          created_at?: string
          created_by: string
          department_id: string
          ends_at: string
          id?: string
          reason: string
          starts_at: string
        }
        Update: {
          car_id?: string
          created_at?: string
          created_by?: string
          department_id?: string
          ends_at?: string
          id?: string
          reason?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_maintenance_blocks_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_maintenance_blocks_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_maintenance_blocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_maintenance_blocks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_odometer_readings: {
        Row: {
          car_id: string
          created_at: string
          department_id: string
          id: string
          kind: Database["public"]["Enums"]["car_odometer_kind"]
          km: number
          note: string | null
          recorded_at: string
          recorded_by: string
          updated_at: string
        }
        Insert: {
          car_id: string
          created_at?: string
          department_id: string
          id?: string
          kind?: Database["public"]["Enums"]["car_odometer_kind"]
          km: number
          note?: string | null
          recorded_at?: string
          recorded_by: string
          updated_at?: string
        }
        Update: {
          car_id?: string
          created_at?: string
          department_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["car_odometer_kind"]
          km?: number
          note?: string | null
          recorded_at?: string
          recorded_by?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_odometer_readings_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_odometer_readings_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_odometer_readings_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_odometer_readings_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_owners: {
        Row: {
          added_by: string | null
          car_id: string
          created_at: string
          department_id: string
          id: string
          profile_id: string
          updated_at: string
        }
        Insert: {
          added_by?: string | null
          car_id: string
          created_at?: string
          department_id: string
          id?: string
          profile_id: string
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          car_id?: string
          created_at?: string
          department_id?: string
          id?: string
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_owners_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_owners_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_owners_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_owners_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_owners_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_replacement_events: {
        Row: {
          actor_id: string | null
          car_id: string
          created_at: string
          department_id: string
          id: string
          kind: string
          plate: string | null
          updated_at: string
        }
        Insert: {
          actor_id?: string | null
          car_id: string
          created_at?: string
          department_id: string
          id?: string
          kind: string
          plate?: string | null
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          car_id?: string
          created_at?: string
          department_id?: string
          id?: string
          kind?: string
          plate?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_replacement_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_replacement_events_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_replacement_events_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_replacement_events_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_seat_configs: {
        Row: {
          adults: number
          boosters: number
          car_id: string
          child_seats: number
          id: string
        }
        Insert: {
          adults: number
          boosters?: number
          car_id: string
          child_seats?: number
          id?: string
        }
        Update: {
          adults?: number
          boosters?: number
          car_id?: string
          child_seats?: number
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_seat_configs_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_seat_configs_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
        ]
      }
      car_task_notices: {
        Row: {
          notification_id: string | null
          notified_at: string
          profile_id: string
          ride_id: string
        }
        Insert: {
          notification_id?: string | null
          notified_at?: string
          profile_id: string
          ride_id: string
        }
        Update: {
          notification_id?: string | null
          notified_at?: string
          profile_id?: string
          ride_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_task_notices_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_task_notices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "car_task_notices_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
        ]
      }
      car_tasks: {
        Row: {
          car_id: string
          created_at: string
          department_id: string
          done_at: string | null
          done_by: string | null
          done_care_event_id: string | null
          done_odometer_reading_id: string | null
          id: string
          kind: Database["public"]["Enums"]["car_task_kind"]
          note: string | null
          requested_at: string
          requested_by: string
          status: Database["public"]["Enums"]["car_task_status"]
          updated_at: string
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        Insert: {
          car_id: string
          created_at?: string
          department_id: string
          done_at?: string | null
          done_by?: string | null
          done_care_event_id?: string | null
          done_odometer_reading_id?: string | null
          id?: string
          kind: Database["public"]["Enums"]["car_task_kind"]
          note?: string | null
          requested_at?: string
          requested_by: string
          status?: Database["public"]["Enums"]["car_task_status"]
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          car_id?: string
          created_at?: string
          department_id?: string
          done_at?: string | null
          done_by?: string | null
          done_care_event_id?: string | null
          done_odometer_reading_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["car_task_kind"]
          note?: string | null
          requested_at?: string
          requested_by?: string
          status?: Database["public"]["Enums"]["car_task_status"]
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "car_tasks_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_tasks_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_done_care_event_id_fkey"
            columns: ["done_care_event_id"]
            isOneToOne: false
            referencedRelation: "car_care_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_done_odometer_reading_id_fkey"
            columns: ["done_odometer_reading_id"]
            isOneToOne: false
            referencedRelation: "car_odometer_readings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_tasks_withdrawn_by_fkey"
            columns: ["withdrawn_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cars: {
        Row: {
          base_location_id: string | null
          built_in_boosters: number
          built_in_child_seats: number
          corporation: string | null
          created_at: string
          department_id: string
          features: string[]
          fuel_type: Database["public"]["Enums"]["car_fuel_type"] | null
          id: string
          license_plate: string
          model: string | null
          name: string
          notes: string | null
          owner_id: string | null
          responsible_id: string | null
          retired_at: string | null
          status: Database["public"]["Enums"]["car_status"]
          tire_pressure_front_psi: number | null
          tire_pressure_rear_psi: number | null
          type: Database["public"]["Enums"]["car_type"]
          updated_at: string
          use_scope: Database["public"]["Enums"]["car_use_scope"]
        }
        Insert: {
          base_location_id?: string | null
          built_in_boosters?: number
          built_in_child_seats?: number
          corporation?: string | null
          created_at?: string
          department_id: string
          features?: string[]
          fuel_type?: Database["public"]["Enums"]["car_fuel_type"] | null
          id?: string
          license_plate: string
          model?: string | null
          name: string
          notes?: string | null
          owner_id?: string | null
          responsible_id?: string | null
          retired_at?: string | null
          status?: Database["public"]["Enums"]["car_status"]
          tire_pressure_front_psi?: number | null
          tire_pressure_rear_psi?: number | null
          type?: Database["public"]["Enums"]["car_type"]
          updated_at?: string
          use_scope?: Database["public"]["Enums"]["car_use_scope"]
        }
        Update: {
          base_location_id?: string | null
          built_in_boosters?: number
          built_in_child_seats?: number
          corporation?: string | null
          created_at?: string
          department_id?: string
          features?: string[]
          fuel_type?: Database["public"]["Enums"]["car_fuel_type"] | null
          id?: string
          license_plate?: string
          model?: string | null
          name?: string
          notes?: string | null
          owner_id?: string | null
          responsible_id?: string | null
          retired_at?: string | null
          status?: Database["public"]["Enums"]["car_status"]
          tire_pressure_front_psi?: number | null
          tire_pressure_rear_psi?: number | null
          type?: Database["public"]["Enums"]["car_type"]
          updated_at?: string
          use_scope?: Database["public"]["Enums"]["car_use_scope"]
        }
        Relationships: [
          {
            foreignKeyName: "cars_base_location_id_fkey"
            columns: ["department_id", "base_location_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "cars_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cars_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cars_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      child_guardians: {
        Row: {
          child_id: string
          profile_id: string
        }
        Insert: {
          child_id: string
          profile_id: string
        }
        Update: {
          child_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_guardians_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_guardians_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      children: {
        Row: {
          birth_year: number | null
          created_at: string
          department_id: string
          full_name: string
          id: string
        }
        Insert: {
          birth_year?: number | null
          created_at?: string
          department_id: string
          full_name: string
          id?: string
        }
        Update: {
          birth_year?: number | null
          created_at?: string
          department_id?: string
          full_name?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "children_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          app_version: string | null
          created_at: string
          id: number
          message: string
          profile_id: string | null
          stack: string | null
          url: string | null
          user_agent: string | null
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: never
          message: string
          profile_id?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: never
          message?: string
          profile_id?: string | null
          stack?: string | null
          url?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_errors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_preferences: {
        Row: {
          app_version: string | null
          created_at: string
          device_id: string
          id: string
          prefs: Json
          profile_id: string
          reported_at: string
          updated_at: string
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          device_id: string
          id?: string
          prefs?: Json
          profile_id: string
          reported_at?: string
          updated_at?: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_id?: string
          id?: string
          prefs?: Json
          profile_id?: string
          reported_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_preferences_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      department_change_seq: {
        Row: {
          created_at: string
          department_id: string
          seq: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          seq?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          seq?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_change_seq_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: true
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      department_members: {
        Row: {
          added_by: string | null
          created_at: string
          default_origin_id: string | null
          department_id: string
          is_car_admin: boolean
          preferred_car_id: string | null
          profile_id: string
          removed_at: string | null
          role: Database["public"]["Enums"]["role"]
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          default_origin_id?: string | null
          department_id: string
          is_car_admin?: boolean
          preferred_car_id?: string | null
          profile_id: string
          removed_at?: string | null
          role?: Database["public"]["Enums"]["role"]
        }
        Update: {
          added_by?: string | null
          created_at?: string
          default_origin_id?: string | null
          department_id?: string
          is_car_admin?: boolean
          preferred_car_id?: string | null
          profile_id?: string
          removed_at?: string | null
          role?: Database["public"]["Enums"]["role"]
        }
        Relationships: [
          {
            foreignKeyName: "department_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_members_default_origin_id_fkey"
            columns: ["department_id", "default_origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "department_members_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_members_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "department_members_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      department_settings: {
        Row: {
          anyone_edits_rides: boolean
          ask_direct_send: boolean
          auto_apply_accepted_proposals: boolean
          board_start_time: string
          chauffeur_dwell_minutes: number
          close_dow: number
          close_time: string
          closing_reminder_hours: number[]
          day_end_time: string
          department_id: string
          detour_limit_km: number
          detour_limit_minutes: number
          join_radius_km: number
          open_dow: number
          open_time: string
          overrides: Json
          planning_car_multiplier: number
          planning_full_pct: number
          planning_good_pct: number
          planning_week_cost_pct: number
          proposal_expiry_hours: number
          proposal_expiry_mode: string
          proposals_offline: boolean
          publish_dow: number
          publish_time: string
          rush_afternoon_end: string
          rush_afternoon_percent: number
          rush_afternoon_start: string
          rush_morning_end: string
          rush_morning_percent: number
          rush_morning_start: string
          send_all_reminder_minutes: number
          stop_minutes: number
          travel_margin_percent: number
          turnaround_minutes: number
          updated_at: string | null
          updated_by: string | null
          weeks_open_ahead: number
        }
        Insert: {
          anyone_edits_rides?: boolean
          ask_direct_send?: boolean
          auto_apply_accepted_proposals?: boolean
          board_start_time?: string
          chauffeur_dwell_minutes?: number
          close_dow?: number
          close_time?: string
          closing_reminder_hours?: number[]
          day_end_time?: string
          department_id: string
          detour_limit_km?: number
          detour_limit_minutes?: number
          join_radius_km?: number
          open_dow?: number
          open_time?: string
          overrides?: Json
          planning_car_multiplier?: number
          planning_full_pct?: number
          planning_good_pct?: number
          planning_week_cost_pct?: number
          proposal_expiry_hours?: number
          proposal_expiry_mode?: string
          proposals_offline?: boolean
          publish_dow?: number
          publish_time?: string
          rush_afternoon_end?: string
          rush_afternoon_percent?: number
          rush_afternoon_start?: string
          rush_morning_end?: string
          rush_morning_percent?: number
          rush_morning_start?: string
          send_all_reminder_minutes?: number
          stop_minutes?: number
          travel_margin_percent?: number
          turnaround_minutes?: number
          updated_at?: string | null
          updated_by?: string | null
          weeks_open_ahead?: number
        }
        Update: {
          anyone_edits_rides?: boolean
          ask_direct_send?: boolean
          auto_apply_accepted_proposals?: boolean
          board_start_time?: string
          chauffeur_dwell_minutes?: number
          close_dow?: number
          close_time?: string
          closing_reminder_hours?: number[]
          day_end_time?: string
          department_id?: string
          detour_limit_km?: number
          detour_limit_minutes?: number
          join_radius_km?: number
          open_dow?: number
          open_time?: string
          overrides?: Json
          planning_car_multiplier?: number
          planning_full_pct?: number
          planning_good_pct?: number
          planning_week_cost_pct?: number
          proposal_expiry_hours?: number
          proposal_expiry_mode?: string
          proposals_offline?: boolean
          publish_dow?: number
          publish_time?: string
          rush_afternoon_end?: string
          rush_afternoon_percent?: number
          rush_afternoon_start?: string
          rush_morning_end?: string
          rush_morning_percent?: number
          rush_morning_start?: string
          send_all_reminder_minutes?: number
          stop_minutes?: number
          travel_margin_percent?: number
          turnaround_minutes?: number
          updated_at?: string | null
          updated_by?: string | null
          weeks_open_ahead?: number
        }
        Relationships: [
          {
            foreignKeyName: "department_settings_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: true
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          home_destination_id: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          home_destination_id?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          home_destination_id?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_home_destination_fk"
            columns: ["id", "home_destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
        ]
      }
      destinations: {
        Row: {
          aliases: string[]
          created_at: string
          created_by: string | null
          department_id: string
          distance_km: number | null
          id: string
          is_approved: boolean
          is_drop_point: boolean
          lat: number | null
          lng: number | null
          name: string
          public_transport_score: number | null
          travel_minutes: number | null
          updated_at: string
          zone: string
        }
        Insert: {
          aliases?: string[]
          created_at?: string
          created_by?: string | null
          department_id: string
          distance_km?: number | null
          id?: string
          is_approved?: boolean
          is_drop_point?: boolean
          lat?: number | null
          lng?: number | null
          name: string
          public_transport_score?: number | null
          travel_minutes?: number | null
          updated_at?: string
          zone?: string
        }
        Update: {
          aliases?: string[]
          created_at?: string
          created_by?: string | null
          department_id?: string
          distance_km?: number | null
          id?: string
          is_approved?: boolean
          is_drop_point?: boolean
          lat?: number | null
          lng?: number | null
          name?: string
          public_transport_score?: number | null
          travel_minutes?: number | null
          updated_at?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "destinations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "destinations_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      freed_slot_claims: {
        Row: {
          claimed_at: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          offer_id: string
          offered_at: string | null
          profile_id: string
          request_id: string
          status: Database["public"]["Enums"]["freed_claim_status"]
        }
        Insert: {
          claimed_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          offer_id: string
          offered_at?: string | null
          profile_id: string
          request_id: string
          status?: Database["public"]["Enums"]["freed_claim_status"]
        }
        Update: {
          claimed_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          offer_id?: string
          offered_at?: string | null
          profile_id?: string
          request_id?: string
          status?: Database["public"]["Enums"]["freed_claim_status"]
        }
        Relationships: [
          {
            foreignKeyName: "freed_slot_claims_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_claims_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "freed_slot_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_claims_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_claims_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_claims_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      freed_slot_offers: {
        Row: {
          cancelled_ride_id: string
          car_id: string
          cause_actor: string | null
          cause_kind: string | null
          cause_owner_id: string | null
          close_reason: string | null
          created_at: string
          department_id: string
          ends_at: string
          excluded_request_ids: string[]
          expires_at: string
          group_id: string | null
          id: string
          kept_ride: boolean
          options: Json
          resolved_at: string | null
          resolved_by: string | null
          starts_at: string
          status: Database["public"]["Enums"]["freed_offer_status"]
          week_start: string
          winning_request_id: string | null
        }
        Insert: {
          cancelled_ride_id: string
          car_id: string
          cause_actor?: string | null
          cause_kind?: string | null
          cause_owner_id?: string | null
          close_reason?: string | null
          created_at?: string
          department_id: string
          ends_at: string
          excluded_request_ids?: string[]
          expires_at: string
          group_id?: string | null
          id?: string
          kept_ride?: boolean
          options?: Json
          resolved_at?: string | null
          resolved_by?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["freed_offer_status"]
          week_start: string
          winning_request_id?: string | null
        }
        Update: {
          cancelled_ride_id?: string
          car_id?: string
          cause_actor?: string | null
          cause_kind?: string | null
          cause_owner_id?: string | null
          close_reason?: string | null
          created_at?: string
          department_id?: string
          ends_at?: string
          excluded_request_ids?: string[]
          expires_at?: string
          group_id?: string | null
          id?: string
          kept_ride?: boolean
          options?: Json
          resolved_at?: string | null
          resolved_by?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["freed_offer_status"]
          week_start?: string
          winning_request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_cancelled_ride_id_fkey"
            columns: ["cancelled_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "freed_slot_offers_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "v_waitlist_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "waitlist_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "freed_slot_offers_winning_request_id_fkey"
            columns: ["winning_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "freed_slot_offers_winning_request_id_fkey"
            columns: ["winning_request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      held_notices: {
        Row: {
          actor_id: string | null
          after_view: Json | null
          before_view: Json | null
          change_kind: string
          created_at: string
          data: Json
          day: string | null
          dedupe_key: string | null
          department_id: string
          event: Database["public"]["Enums"]["notification_event"]
          id: string
          recipient_id: string
          seq: number
          subject_id: string | null
          subject_kind: string
          updated_at: string
          vars: Json
          week_start: string
        }
        Insert: {
          actor_id?: string | null
          after_view?: Json | null
          before_view?: Json | null
          change_kind: string
          created_at?: string
          data?: Json
          day?: string | null
          dedupe_key?: string | null
          department_id: string
          event: Database["public"]["Enums"]["notification_event"]
          id?: string
          recipient_id: string
          seq?: never
          subject_id?: string | null
          subject_kind: string
          updated_at?: string
          vars?: Json
          week_start: string
        }
        Update: {
          actor_id?: string | null
          after_view?: Json | null
          before_view?: Json | null
          change_kind?: string
          created_at?: string
          data?: Json
          day?: string | null
          dedupe_key?: string | null
          department_id?: string
          event?: Database["public"]["Enums"]["notification_event"]
          id?: string
          recipient_id?: string
          seq?: never
          subject_id?: string | null
          subject_kind?: string
          updated_at?: string
          vars?: Json
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "held_notices_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "held_notices_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "held_notices_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ignored_place_texts: {
        Row: {
          created_at: string
          created_by: string | null
          department_id: string
          id: string
          text: string
          text_key: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          department_id: string
          id?: string
          text: string
          text_key?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department_id?: string
          id?: string
          text?: string
          text_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ignored_place_texts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ignored_place_texts_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      member_invites: {
        Row: {
          consumed_at: string | null
          created_at: string
          department_id: string
          email: string
          full_name: string | null
          id: string
          invited_by: string | null
          phone: string | null
          role: Database["public"]["Enums"]["role"]
        }
        Insert: {
          consumed_at?: string | null
          created_at?: string
          department_id: string
          email: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["role"]
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          department_id?: string
          email?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["role"]
        }
        Relationships: [
          {
            foreignKeyName: "member_invites_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_event_meta: {
        Row: {
          category: string
          created_at: string
          event: Database["public"]["Enums"]["notification_event"]
          member_mutable: boolean
          sadran_role: boolean
          updated_at: string
          week_scoped: boolean
        }
        Insert: {
          category: string
          created_at?: string
          event: Database["public"]["Enums"]["notification_event"]
          member_mutable?: boolean
          sadran_role?: boolean
          updated_at?: string
          week_scoped?: boolean
        }
        Update: {
          category?: string
          created_at?: string
          event?: Database["public"]["Enums"]["notification_event"]
          member_mutable?: boolean
          sadran_role?: boolean
          updated_at?: string
          week_scoped?: boolean
        }
        Relationships: []
      }
      notification_templates: {
        Row: {
          body: string
          channel: Database["public"]["Enums"]["notification_channel"]
          default_body: string | null
          default_title: string | null
          event: Database["public"]["Enums"]["notification_event"]
          id: string
          title: string | null
          updated_at: string | null
          updated_by: string | null
          variant: string | null
        }
        Insert: {
          body: string
          channel: Database["public"]["Enums"]["notification_channel"]
          default_body?: string | null
          default_title?: string | null
          event: Database["public"]["Enums"]["notification_event"]
          id?: string
          title?: string | null
          updated_at?: string | null
          updated_by?: string | null
          variant?: string | null
        }
        Update: {
          body?: string
          channel?: Database["public"]["Enums"]["notification_channel"]
          default_body?: string | null
          default_title?: string | null
          event?: Database["public"]["Enums"]["notification_event"]
          id?: string
          title?: string | null
          updated_at?: string | null
          updated_by?: string | null
          variant?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_templates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body_he: string
          created_at: string
          data: Json
          dedupe_key: string | null
          department_id: string | null
          event: Database["public"]["Enums"]["notification_event"]
          id: string
          read_at: string | null
          recipient_id: string
          title_he: string
          week_start: string | null
        }
        Insert: {
          body_he: string
          created_at?: string
          data?: Json
          dedupe_key?: string | null
          department_id?: string | null
          event: Database["public"]["Enums"]["notification_event"]
          id?: string
          read_at?: string | null
          recipient_id: string
          title_he: string
          week_start?: string | null
        }
        Update: {
          body_he?: string
          created_at?: string
          data?: Json
          dedupe_key?: string | null
          department_id?: string | null
          event?: Database["public"]["Enums"]["notification_event"]
          id?: string
          read_at?: string | null
          recipient_id?: string
          title_he?: string
          week_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      place_distances: {
        Row: {
          created_at: string
          department_id: string
          distance_km: number
          from_id: string
          id: string
          source: string
          to_id: string
          travel_minutes: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          distance_km: number
          from_id: string
          id?: string
          source?: string
          to_id: string
          travel_minutes: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          distance_km?: number
          from_id?: string
          id?: string
          source?: string
          to_id?: string
          travel_minutes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "place_distances_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "place_distances_from_id_fkey"
            columns: ["department_id", "from_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "place_distances_to_id_fkey"
            columns: ["department_id", "to_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
        ]
      }
      policies: {
        Row: {
          created_at: string
          created_by: string | null
          current_version_id: string | null
          department_id: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          department_id: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_version_id?: string | null
          department_id?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "policies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_current_version_fk"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "policy_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      policy_versions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          note: string | null
          policy_id: string
          rules: Json
          settings: Json
          version_no: number
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          note?: string | null
          policy_id: string
          rules: Json
          settings?: Json
          version_no: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          note?: string | null
          policy_id?: string
          rules?: Json
          settings?: Json
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "policy_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policy_versions_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          approval_status: Database["public"]["Enums"]["approval_status"]
          approved_at: string | null
          approved_by: string | null
          avatar_url: string | null
          classic_request_form: boolean
          created_at: string
          default_boosters: number
          default_child_seats: number
          default_department_id: string | null
          display_name: string | null
          does_not_drive: boolean
          driver_reminder: boolean | null
          email: string
          full_name: string
          google_name: string
          home_week_preference: Database["public"]["Enums"]["home_week_preference"]
          id: string
          is_admin: boolean
          muted_events: Database["public"]["Enums"]["notification_event"][]
          my_rides_week_view: boolean
          phone: string | null
          push_on_ride_edits: boolean
          sadran_waitlist_notices: boolean
          updated_at: string
        }
        Insert: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          classic_request_form?: boolean
          created_at?: string
          default_boosters?: number
          default_child_seats?: number
          default_department_id?: string | null
          display_name?: string | null
          does_not_drive?: boolean
          driver_reminder?: boolean | null
          email: string
          full_name?: string
          google_name?: string
          home_week_preference?: Database["public"]["Enums"]["home_week_preference"]
          id: string
          is_admin?: boolean
          muted_events?: Database["public"]["Enums"]["notification_event"][]
          my_rides_week_view?: boolean
          phone?: string | null
          push_on_ride_edits?: boolean
          sadran_waitlist_notices?: boolean
          updated_at?: string
        }
        Update: {
          approval_status?: Database["public"]["Enums"]["approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          classic_request_form?: boolean
          created_at?: string
          default_boosters?: number
          default_child_seats?: number
          default_department_id?: string | null
          display_name?: string | null
          does_not_drive?: boolean
          driver_reminder?: boolean | null
          email?: string
          full_name?: string
          google_name?: string
          home_week_preference?: Database["public"]["Enums"]["home_week_preference"]
          id?: string
          is_admin?: boolean
          muted_events?: Database["public"]["Enums"]["notification_event"][]
          my_rides_week_view?: boolean
          phone?: string | null
          push_on_ride_edits?: boolean
          sadran_waitlist_notices?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_default_department_id_fkey"
            columns: ["default_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_parties: {
        Row: {
          id: string
          offer_notice_opened: boolean | null
          profile_id: string
          proposal_id: string
          request_id: string | null
          responded_at: string | null
          responded_by: string | null
          responded_via: Database["public"]["Enums"]["answer_channel"] | null
          response: Database["public"]["Enums"]["party_response"]
          token_hash: string
        }
        Insert: {
          id?: string
          offer_notice_opened?: boolean | null
          profile_id: string
          proposal_id: string
          request_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          responded_via?: Database["public"]["Enums"]["answer_channel"] | null
          response?: Database["public"]["Enums"]["party_response"]
          token_hash: string
        }
        Update: {
          id?: string
          offer_notice_opened?: boolean | null
          profile_id?: string
          proposal_id?: string
          request_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          responded_via?: Database["public"]["Enums"]["answer_channel"] | null
          response?: Database["public"]["Enums"]["party_response"]
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_parties_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_parties_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_parties_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["pending_proposal_id"]
          },
          {
            foreignKeyName: "proposal_parties_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_parties_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "proposal_parties_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      proposals: {
        Row: {
          answer_note: string | null
          answered_at: string | null
          answered_by: string | null
          answered_via: Database["public"]["Enums"]["answer_channel"] | null
          applied_at: string | null
          applied_ride_id: string | null
          created_at: string
          created_by: string
          created_via: string
          department_id: string
          expires_at: string | null
          id: string
          payload: Json
          previous_status: Database["public"]["Enums"]["request_status"]
          reason_he: string
          request_id: string
          ride_id: string | null
          sent_at: string | null
          sent_by: string | null
          sent_via: Database["public"]["Enums"]["notification_channel"][]
          status: Database["public"]["Enums"]["proposal_status"]
          token_hash: string
          type: Database["public"]["Enums"]["proposal_type"]
          updated_at: string
          version: number
          waiting_for: string[]
          week_start: string
        }
        Insert: {
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          answered_via?: Database["public"]["Enums"]["answer_channel"] | null
          applied_at?: string | null
          applied_ride_id?: string | null
          created_at?: string
          created_by: string
          created_via?: string
          department_id: string
          expires_at?: string | null
          id?: string
          payload: Json
          previous_status: Database["public"]["Enums"]["request_status"]
          reason_he: string
          request_id: string
          ride_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: Database["public"]["Enums"]["notification_channel"][]
          status?: Database["public"]["Enums"]["proposal_status"]
          token_hash: string
          type: Database["public"]["Enums"]["proposal_type"]
          updated_at?: string
          version?: number
          waiting_for?: string[]
          week_start: string
        }
        Update: {
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          answered_via?: Database["public"]["Enums"]["answer_channel"] | null
          applied_at?: string | null
          applied_ride_id?: string | null
          created_at?: string
          created_by?: string
          created_via?: string
          department_id?: string
          expires_at?: string | null
          id?: string
          payload?: Json
          previous_status?: Database["public"]["Enums"]["request_status"]
          reason_he?: string
          request_id?: string
          ride_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: Database["public"]["Enums"]["notification_channel"][]
          status?: Database["public"]["Enums"]["proposal_status"]
          token_hash?: string
          type?: Database["public"]["Enums"]["proposal_type"]
          updated_at?: string
          version?: number
          waiting_for?: string[]
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposals_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "proposals_applied_ride_id_fkey"
            columns: ["applied_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "proposals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "proposals_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "proposals_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      push_outbox: {
        Row: {
          attempts: number
          created_at: string
          id: number
          last_error: string | null
          next_attempt_at: string
          notification_id: string
          payload: Json
          sent_at: string | null
          status: Database["public"]["Enums"]["push_outbox_status"]
          subscription_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: never
          last_error?: string | null
          next_attempt_at?: string
          notification_id: string
          payload: Json
          sent_at?: string | null
          status?: Database["public"]["Enums"]["push_outbox_status"]
          subscription_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: never
          last_error?: string | null
          next_attempt_at?: string
          notification_id?: string
          payload?: Json
          sent_at?: string | null
          status?: Database["public"]["Enums"]["push_outbox_status"]
          subscription_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_outbox_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_outbox_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failure_count: number
          id: string
          last_used_at: string | null
          p256dh: string
          profile_id: string
          user_agent: string | null
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failure_count?: number
          id?: string
          last_used_at?: string | null
          p256dh: string
          profile_id: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failure_count?: number
          id?: string
          last_used_at?: string | null
          p256dh?: string
          profile_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      request_alternatives: {
        Row: {
          applied_at: string | null
          arrive_by: string
          created_at: string
          department_id: string
          drop_place_id: string | null
          drop_place_text: string | null
          id: string
          original_main: Json | null
          pickup: boolean
          pickup_at: string | null
          pickup_place_id: string | null
          pickup_place_text: string | null
          request_id: string
          updated_at: string
          week_start: string
        }
        Insert: {
          applied_at?: string | null
          arrive_by: string
          created_at?: string
          department_id: string
          drop_place_id?: string | null
          drop_place_text?: string | null
          id?: string
          original_main?: Json | null
          pickup?: boolean
          pickup_at?: string | null
          pickup_place_id?: string | null
          pickup_place_text?: string | null
          request_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          applied_at?: string | null
          arrive_by?: string
          created_at?: string
          department_id?: string
          drop_place_id?: string | null
          drop_place_text?: string | null
          id?: string
          original_main?: Json | null
          pickup?: boolean
          pickup_at?: string | null
          pickup_place_id?: string | null
          pickup_place_text?: string | null
          request_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_alternatives_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_alternatives_pickup_place_fk"
            columns: ["department_id", "pickup_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_alternatives_place_fk"
            columns: ["department_id", "drop_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_alternatives_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_alternatives_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "request_alternatives_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      request_children: {
        Row: {
          child_id: string
          request_id: string
        }
        Insert: {
          child_id: string
          request_id: string
        }
        Update: {
          child_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_children_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_children_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_children_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      request_companions: {
        Row: {
          profile_id: string
          request_id: string
        }
        Insert: {
          profile_id: string
          request_id: string
        }
        Update: {
          profile_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_companions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_companions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_companions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      request_rider_stops: {
        Row: {
          alight_place_id: string | null
          alight_place_text: string | null
          board_place_id: string | null
          board_place_text: string | null
          created_at: string
          department_id: string
          id: string
          leg: Database["public"]["Enums"]["ride_leg"]
          request_id: string
          rider_key: string
          rides: boolean
          seat_kind: string
          updated_at: string
        }
        Insert: {
          alight_place_id?: string | null
          alight_place_text?: string | null
          board_place_id?: string | null
          board_place_text?: string | null
          created_at?: string
          department_id: string
          id?: string
          leg: Database["public"]["Enums"]["ride_leg"]
          request_id: string
          rider_key: string
          rides?: boolean
          seat_kind?: string
          updated_at?: string
        }
        Update: {
          alight_place_id?: string | null
          alight_place_text?: string | null
          board_place_id?: string | null
          board_place_text?: string | null
          created_at?: string
          department_id?: string
          id?: string
          leg?: Database["public"]["Enums"]["ride_leg"]
          request_id?: string
          rider_key?: string
          rides?: boolean
          seat_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_rider_stops_alight_place_fkey"
            columns: ["department_id", "alight_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_rider_stops_board_place_fkey"
            columns: ["department_id", "board_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_rider_stops_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_rider_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_rider_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      request_stops: {
        Row: {
          created_at: string
          department_id: string
          fixed_anchor: Database["public"]["Enums"]["time_anchor"] | null
          fixed_at: string | null
          flex_minutes: number
          id: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string | null
          place_text: string | null
          position: number
          request_id: string
          stay_minutes: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          fixed_anchor?: Database["public"]["Enums"]["time_anchor"] | null
          fixed_at?: string | null
          flex_minutes?: number
          id?: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id?: string | null
          place_text?: string | null
          position: number
          request_id: string
          stay_minutes?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          fixed_anchor?: Database["public"]["Enums"]["time_anchor"] | null
          fixed_at?: string | null
          flex_minutes?: number
          id?: string
          leg?: Database["public"]["Enums"]["ride_leg"]
          place_id?: string | null
          place_text?: string | null
          position?: number
          request_id?: string
          stay_minutes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_stops_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_stops_place_id_fkey"
            columns: ["department_id", "place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      request_templates: {
        Row: {
          adults: number
          arrive_by_time: string | null
          boosters: number
          cancelled_at: string | null
          child_ids: string[]
          child_seats: number
          companion_ids: string[]
          created_at: string
          depart_anchor: Database["public"]["Enums"]["time_anchor"]
          depart_dow: number | null
          depart_time: string | null
          department_id: string
          destination_id: string | null
          destination_text: string | null
          duration_locked: boolean
          flex_depart_early: string
          flex_depart_late: string
          flex_return_early: string
          flex_return_late: string
          guest_passenger_names: string[]
          has_luggage: boolean
          id: string
          is_active: boolean
          keep_car_at_destination: boolean
          last_materialized_week: string | null
          leave_dest_time: string | null
          needs_car_at_destination: boolean
          needs_tow_hitch: boolean
          notes: string | null
          one_way_car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id: string | null
          origin_text: string | null
          paused_until: string | null
          planned_date: string | null
          planned_until: string | null
          preferred_car_id: string | null
          repeat_anchor_week: string | null
          repeat_every_weeks: number
          requester_id: string
          return_anchor: Database["public"]["Enums"]["time_anchor"]
          return_dow: number | null
          return_time: string | null
          ride_description: string | null
          ride_type_id: string
          schedule: Database["public"]["Enums"]["template_schedule"]
          snoozed_until_week: string | null
          source_request_id: string | null
          stopped_at: string | null
          stops: Json
          trip_shape: Database["public"]["Enums"]["trip_shape"]
          trip_type: Database["public"]["Enums"]["trip_type"]
          updated_at: string
        }
        Insert: {
          adults?: number
          arrive_by_time?: string | null
          boosters?: number
          cancelled_at?: string | null
          child_ids?: string[]
          child_seats?: number
          companion_ids?: string[]
          created_at?: string
          depart_anchor?: Database["public"]["Enums"]["time_anchor"]
          depart_dow?: number | null
          depart_time?: string | null
          department_id: string
          destination_id?: string | null
          destination_text?: string | null
          duration_locked?: boolean
          flex_depart_early?: string
          flex_depart_late?: string
          flex_return_early?: string
          flex_return_late?: string
          guest_passenger_names?: string[]
          has_luggage?: boolean
          id?: string
          is_active?: boolean
          keep_car_at_destination?: boolean
          last_materialized_week?: string | null
          leave_dest_time?: string | null
          needs_car_at_destination?: boolean
          needs_tow_hitch?: boolean
          notes?: string | null
          one_way_car_mode?: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id?: string | null
          origin_text?: string | null
          paused_until?: string | null
          planned_date?: string | null
          planned_until?: string | null
          preferred_car_id?: string | null
          repeat_anchor_week?: string | null
          repeat_every_weeks?: number
          requester_id: string
          return_anchor?: Database["public"]["Enums"]["time_anchor"]
          return_dow?: number | null
          return_time?: string | null
          ride_description?: string | null
          ride_type_id: string
          schedule?: Database["public"]["Enums"]["template_schedule"]
          snoozed_until_week?: string | null
          source_request_id?: string | null
          stopped_at?: string | null
          stops?: Json
          trip_shape?: Database["public"]["Enums"]["trip_shape"]
          trip_type?: Database["public"]["Enums"]["trip_type"]
          updated_at?: string
        }
        Update: {
          adults?: number
          arrive_by_time?: string | null
          boosters?: number
          cancelled_at?: string | null
          child_ids?: string[]
          child_seats?: number
          companion_ids?: string[]
          created_at?: string
          depart_anchor?: Database["public"]["Enums"]["time_anchor"]
          depart_dow?: number | null
          depart_time?: string | null
          department_id?: string
          destination_id?: string | null
          destination_text?: string | null
          duration_locked?: boolean
          flex_depart_early?: string
          flex_depart_late?: string
          flex_return_early?: string
          flex_return_late?: string
          guest_passenger_names?: string[]
          has_luggage?: boolean
          id?: string
          is_active?: boolean
          keep_car_at_destination?: boolean
          last_materialized_week?: string | null
          leave_dest_time?: string | null
          needs_car_at_destination?: boolean
          needs_tow_hitch?: boolean
          notes?: string | null
          one_way_car_mode?: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id?: string | null
          origin_text?: string | null
          paused_until?: string | null
          planned_date?: string | null
          planned_until?: string | null
          preferred_car_id?: string | null
          repeat_anchor_week?: string | null
          repeat_every_weeks?: number
          requester_id?: string
          return_anchor?: Database["public"]["Enums"]["time_anchor"]
          return_dow?: number | null
          return_time?: string | null
          ride_description?: string | null
          ride_type_id?: string
          schedule?: Database["public"]["Enums"]["template_schedule"]
          snoozed_until_week?: string | null
          source_request_id?: string | null
          stopped_at?: string | null
          stops?: Json
          trip_shape?: Database["public"]["Enums"]["trip_shape"]
          trip_type?: Database["public"]["Enums"]["trip_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_templates_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_destination_id_fkey"
            columns: ["department_id", "destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_templates_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_templates_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "request_templates_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_ride_type_id_fkey"
            columns: ["department_id", "ride_type_id"]
            isOneToOne: false
            referencedRelation: "ride_types"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_templates_source_request_id_fkey"
            columns: ["source_request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_source_request_id_fkey"
            columns: ["source_request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      requests: {
        Row: {
          adults: number
          arrive_by: string | null
          boosters: number
          changed_since_solve: boolean
          child_seats: number
          created_at: string
          depart_anchor: Database["public"]["Enums"]["time_anchor"]
          depart_at: string | null
          department_id: string
          destination_id: string | null
          destination_text: string | null
          duration_locked: boolean
          fallback: Database["public"]["Enums"]["request_fallback"]
          filed_by: string
          flex_depart_early: string
          flex_depart_late: string
          flex_return_early: string
          flex_return_late: string
          freed_slot_opt_out: boolean
          guest_passenger_names: string[]
          has_luggage: boolean
          id: string
          is_late: boolean
          join_ride_id: string | null
          keep_car_at_destination: boolean
          kept_return_at: string | null
          leave_dest_at: string | null
          luggage_waived_at: string | null
          luggage_waived_by: string | null
          manual_boost: number
          manual_boost_reason: string | null
          needs_car_at_destination: boolean
          needs_tow_hitch: boolean
          notes: string | null
          one_way_car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id: string | null
          origin_text: string | null
          original_depart_at: string | null
          original_return_at: string | null
          plan_b_parent_id: string | null
          preferred_car_id: string | null
          requester_id: string
          reserved_at: string | null
          return_anchor: Database["public"]["Enums"]["time_anchor"]
          return_at: string | null
          ride_description: string | null
          ride_type_id: string
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served_by_alternative: boolean
          status: Database["public"]["Enums"]["request_status"]
          status_reason: string | null
          submitted_at: string | null
          template_id: string | null
          trip_shape: Database["public"]["Enums"]["trip_shape"]
          trip_type: Database["public"]["Enums"]["trip_type"]
          updated_at: string
          version: number
          week_start: string
        }
        Insert: {
          adults?: number
          arrive_by?: string | null
          boosters?: number
          changed_since_solve?: boolean
          child_seats?: number
          created_at?: string
          depart_anchor?: Database["public"]["Enums"]["time_anchor"]
          depart_at?: string | null
          department_id: string
          destination_id?: string | null
          destination_text?: string | null
          duration_locked?: boolean
          fallback?: Database["public"]["Enums"]["request_fallback"]
          filed_by: string
          flex_depart_early?: string
          flex_depart_late?: string
          flex_return_early?: string
          flex_return_late?: string
          freed_slot_opt_out?: boolean
          guest_passenger_names?: string[]
          has_luggage?: boolean
          id?: string
          is_late?: boolean
          join_ride_id?: string | null
          keep_car_at_destination?: boolean
          kept_return_at?: string | null
          leave_dest_at?: string | null
          luggage_waived_at?: string | null
          luggage_waived_by?: string | null
          manual_boost?: number
          manual_boost_reason?: string | null
          needs_car_at_destination?: boolean
          needs_tow_hitch?: boolean
          notes?: string | null
          one_way_car_mode?: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id?: string | null
          origin_text?: string | null
          original_depart_at?: string | null
          original_return_at?: string | null
          plan_b_parent_id?: string | null
          preferred_car_id?: string | null
          requester_id: string
          reserved_at?: string | null
          return_anchor?: Database["public"]["Enums"]["time_anchor"]
          return_at?: string | null
          ride_description?: string | null
          ride_type_id: string
          series_count?: number | null
          series_id?: string | null
          series_index?: number | null
          served_by_alternative?: boolean
          status?: Database["public"]["Enums"]["request_status"]
          status_reason?: string | null
          submitted_at?: string | null
          template_id?: string | null
          trip_shape?: Database["public"]["Enums"]["trip_shape"]
          trip_type?: Database["public"]["Enums"]["trip_type"]
          updated_at?: string
          version?: number
          week_start: string
        }
        Update: {
          adults?: number
          arrive_by?: string | null
          boosters?: number
          changed_since_solve?: boolean
          child_seats?: number
          created_at?: string
          depart_anchor?: Database["public"]["Enums"]["time_anchor"]
          depart_at?: string | null
          department_id?: string
          destination_id?: string | null
          destination_text?: string | null
          duration_locked?: boolean
          fallback?: Database["public"]["Enums"]["request_fallback"]
          filed_by?: string
          flex_depart_early?: string
          flex_depart_late?: string
          flex_return_early?: string
          flex_return_late?: string
          freed_slot_opt_out?: boolean
          guest_passenger_names?: string[]
          has_luggage?: boolean
          id?: string
          is_late?: boolean
          join_ride_id?: string | null
          keep_car_at_destination?: boolean
          kept_return_at?: string | null
          leave_dest_at?: string | null
          luggage_waived_at?: string | null
          luggage_waived_by?: string | null
          manual_boost?: number
          manual_boost_reason?: string | null
          needs_car_at_destination?: boolean
          needs_tow_hitch?: boolean
          notes?: string | null
          one_way_car_mode?: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id?: string | null
          origin_text?: string | null
          original_depart_at?: string | null
          original_return_at?: string | null
          plan_b_parent_id?: string | null
          preferred_car_id?: string | null
          requester_id?: string
          reserved_at?: string | null
          return_anchor?: Database["public"]["Enums"]["time_anchor"]
          return_at?: string | null
          ride_description?: string | null
          ride_type_id?: string
          series_count?: number | null
          series_id?: string | null
          series_index?: number | null
          served_by_alternative?: boolean
          status?: Database["public"]["Enums"]["request_status"]
          status_reason?: string | null
          submitted_at?: string | null
          template_id?: string | null
          trip_shape?: Database["public"]["Enums"]["trip_shape"]
          trip_type?: Database["public"]["Enums"]["trip_type"]
          updated_at?: string
          version?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_destination_id_fkey"
            columns: ["department_id", "destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "requests_filed_by_fkey"
            columns: ["filed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "requests_join_ride_fk"
            columns: ["join_ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "requests_luggage_waived_by_fkey"
            columns: ["luggage_waived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "requests_plan_b_parent_id_fkey"
            columns: ["plan_b_parent_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_plan_b_parent_id_fkey"
            columns: ["plan_b_parent_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "requests_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "requests_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_ride_type_id_fkey"
            columns: ["department_id", "ride_type_id"]
            isOneToOne: false
            referencedRelation: "ride_types"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "requests_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "request_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "v_request_template_suggestions"
            referencedColumns: ["template_id"]
          },
          {
            foreignKeyName: "requests_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      ride_change_parties: {
        Row: {
          accepted: boolean | null
          change_id: string
          created_at: string
          cut: string | null
          expected_version: number
          id: string
          new_ends_at: string | null
          new_starts_at: string | null
          profile_id: string
          responded_at: string | null
          ride_id: string
          updated_at: string
          version: number
        }
        Insert: {
          accepted?: boolean | null
          change_id: string
          created_at?: string
          cut?: string | null
          expected_version: number
          id?: string
          new_ends_at?: string | null
          new_starts_at?: string | null
          profile_id: string
          responded_at?: string | null
          ride_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          accepted?: boolean | null
          change_id?: string
          created_at?: string
          cut?: string | null
          expected_version?: number
          id?: string
          new_ends_at?: string | null
          new_starts_at?: string | null
          profile_id?: string
          responded_at?: string | null
          ride_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ride_change_parties_change_id_fkey"
            columns: ["change_id"]
            isOneToOne: false
            referencedRelation: "ride_change_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_parties_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_change_parties_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
        ]
      }
      ride_change_requests: {
        Row: {
          allow_small_trunk: boolean
          car_id: string
          closed_reason: string | null
          created_at: string
          department_id: string
          ends_at: string
          expected_version: number
          id: string
          is_planning: boolean
          request_id: string | null
          requester_id: string
          ride_id: string | null
          starts_at: string
          status: string
          talked: boolean
          updated_at: string
          version: number
          week_start: string
        }
        Insert: {
          allow_small_trunk?: boolean
          car_id: string
          closed_reason?: string | null
          created_at?: string
          department_id: string
          ends_at: string
          expected_version: number
          id?: string
          is_planning?: boolean
          request_id?: string | null
          requester_id: string
          ride_id?: string | null
          starts_at: string
          status?: string
          talked?: boolean
          updated_at?: string
          version?: number
          week_start: string
        }
        Update: {
          allow_small_trunk?: boolean
          car_id?: string
          closed_reason?: string | null
          created_at?: string
          department_id?: string
          ends_at?: string
          expected_version?: number
          id?: string
          is_planning?: boolean
          request_id?: string | null
          requester_id?: string
          ride_id?: string | null
          starts_at?: string
          status?: string
          talked?: boolean
          updated_at?: string
          version?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_change_requests_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "ride_change_requests_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "ride_change_requests_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "ride_change_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_change_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
        ]
      }
      ride_editors: {
        Row: {
          created_at: string
          department_id: string
          editor_id: string
          id: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          editor_id: string
          id?: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          editor_id?: string
          id?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_editors_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_editors_editor_id_fkey"
            columns: ["editor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_editors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ride_kept_stops: {
        Row: {
          created_at: string
          department_id: string
          id: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string | null
          place_text: string | null
          position: number
          request_id: string
          ride_id: string
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id?: string | null
          place_text?: string | null
          position: number
          request_id: string
          ride_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          leg?: Database["public"]["Enums"]["ride_leg"]
          place_id?: string | null
          place_text?: string | null
          position?: number
          request_id?: string
          ride_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_kept_stops_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_kept_stops_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_kept_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_kept_stops_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_kept_stops_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      ride_passengers: {
        Row: {
          added_by: string
          alight_place_id: string | null
          alight_place_text: string | null
          board_place_id: string | null
          board_place_text: string | null
          child_id: string | null
          created_at: string
          department_id: string
          display_name: string
          id: string
          leg: Database["public"]["Enums"]["ride_leg"]
          person_id: string | null
          return_alight_place_id: string | null
          return_alight_place_text: string | null
          return_board_place_id: string | null
          return_board_place_text: string | null
          ride_id: string
          seat_kind: string
          updated_at: string
          week_start: string
        }
        Insert: {
          added_by: string
          alight_place_id?: string | null
          alight_place_text?: string | null
          board_place_id?: string | null
          board_place_text?: string | null
          child_id?: string | null
          created_at?: string
          department_id: string
          display_name: string
          id?: string
          leg?: Database["public"]["Enums"]["ride_leg"]
          person_id?: string | null
          return_alight_place_id?: string | null
          return_alight_place_text?: string | null
          return_board_place_id?: string | null
          return_board_place_text?: string | null
          ride_id: string
          seat_kind: string
          updated_at?: string
          week_start: string
        }
        Update: {
          added_by?: string
          alight_place_id?: string | null
          alight_place_text?: string | null
          board_place_id?: string | null
          board_place_text?: string | null
          child_id?: string | null
          created_at?: string
          department_id?: string
          display_name?: string
          id?: string
          leg?: Database["public"]["Enums"]["ride_leg"]
          person_id?: string | null
          return_alight_place_id?: string | null
          return_alight_place_text?: string | null
          return_board_place_id?: string | null
          return_board_place_text?: string | null
          ride_id?: string
          seat_kind?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_passengers_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_alight_place_fkey"
            columns: ["department_id", "alight_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "ride_passengers_board_place_fkey"
            columns: ["department_id", "board_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "ride_passengers_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_return_alight_place_fkey"
            columns: ["department_id", "return_alight_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "ride_passengers_return_board_place_fkey"
            columns: ["department_id", "return_board_place_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_passengers_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_passengers_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      ride_requests: {
        Row: {
          car_mode: Database["public"]["Enums"]["leg_car_mode"]
          chain: string | null
          covers_out: boolean
          covers_return: boolean
          created_at: string
          detour_minutes: number
          leg: Database["public"]["Enums"]["ride_leg"]
          request_id: string
          ride_id: string
          role: Database["public"]["Enums"]["ride_role"]
        }
        Insert: {
          car_mode: Database["public"]["Enums"]["leg_car_mode"]
          chain?: string | null
          covers_out?: boolean
          covers_return?: boolean
          created_at?: string
          detour_minutes?: number
          leg?: Database["public"]["Enums"]["ride_leg"]
          request_id: string
          ride_id: string
          role: Database["public"]["Enums"]["ride_role"]
        }
        Update: {
          car_mode?: Database["public"]["Enums"]["leg_car_mode"]
          chain?: string | null
          covers_out?: boolean
          covers_return?: boolean
          created_at?: string
          detour_minutes?: number
          leg?: Database["public"]["Enums"]["ride_leg"]
          request_id?: string
          ride_id?: string
          role?: Database["public"]["Enums"]["ride_role"]
        }
        Relationships: [
          {
            foreignKeyName: "ride_requests_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_requests_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_requests_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
        ]
      }
      ride_rows: {
        Row: {
          built_at: string
          department_id: string
          ride_id: string
          row: Json
          stretches: Json | null
          week_start: string
        }
        Insert: {
          built_at?: string
          department_id: string
          ride_id: string
          row: Json
          stretches?: Json | null
          week_start: string
        }
        Update: {
          built_at?: string
          department_id?: string
          ride_id?: string
          row?: Json
          stretches?: Json | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "ride_rows_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: true
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
        ]
      }
      ride_rows_dirty: {
        Row: {
          ride_id: string
          txid: number
        }
        Insert: {
          ride_id: string
          txid: number
        }
        Update: {
          ride_id?: string
          txid?: number
        }
        Relationships: []
      }
      ride_types: {
        Row: {
          code: string
          color: Database["public"]["Enums"]["ride_type_color"] | null
          department_id: string
          id: string
          is_active: boolean
          name_he: string
          sort_order: number
        }
        Insert: {
          code: string
          color?: Database["public"]["Enums"]["ride_type_color"] | null
          department_id: string
          id?: string
          is_active?: boolean
          name_he: string
          sort_order?: number
        }
        Update: {
          code?: string
          color?: Database["public"]["Enums"]["ride_type_color"] | null
          department_id?: string
          id?: string
          is_active?: boolean
          name_he?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "ride_types_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      rides: {
        Row: {
          auto_relocation: boolean
          blocked_until: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          car_id: string
          created_at: string
          created_by: string
          created_by_solver_run_id: string | null
          department_id: string
          destination_id: string
          draft_hold: boolean
          driver_id: string | null
          ends_at: string
          flag_reason: string | null
          holds_time_only: boolean
          id: string
          is_pinned: boolean
          needs_driver: boolean
          notes: string | null
          origin_id: string
          overflow_allowed: boolean
          overnight_ack_at: string | null
          overnight_ack_by: string | null
          pin_reason: string | null
          planning_conflict: boolean
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["ride_status"]
          turnaround: string
          turnaround_override_minutes: number | null
          updated_at: string
          version: number
          week_start: string
        }
        Insert: {
          auto_relocation?: boolean
          blocked_until: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          car_id: string
          created_at?: string
          created_by: string
          created_by_solver_run_id?: string | null
          department_id: string
          destination_id: string
          draft_hold?: boolean
          driver_id?: string | null
          ends_at: string
          flag_reason?: string | null
          holds_time_only?: boolean
          id?: string
          is_pinned?: boolean
          needs_driver?: boolean
          notes?: string | null
          origin_id: string
          overflow_allowed?: boolean
          overnight_ack_at?: string | null
          overnight_ack_by?: string | null
          pin_reason?: string | null
          planning_conflict?: boolean
          series_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["ride_status"]
          turnaround?: string
          turnaround_override_minutes?: number | null
          updated_at?: string
          version?: number
          week_start: string
        }
        Update: {
          auto_relocation?: boolean
          blocked_until?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          car_id?: string
          created_at?: string
          created_by?: string
          created_by_solver_run_id?: string | null
          department_id?: string
          destination_id?: string
          draft_hold?: boolean
          driver_id?: string | null
          ends_at?: string
          flag_reason?: string | null
          holds_time_only?: boolean
          id?: string
          is_pinned?: boolean
          needs_driver?: boolean
          notes?: string | null
          origin_id?: string
          overflow_allowed?: boolean
          overnight_ack_at?: string | null
          overnight_ack_by?: string | null
          pin_reason?: string | null
          planning_conflict?: boolean
          series_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["ride_status"]
          turnaround?: string
          turnaround_override_minutes?: number | null
          updated_at?: string
          version?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "rides_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_created_by_solver_run_id_fkey"
            columns: ["created_by_solver_run_id"]
            isOneToOne: false
            referencedRelation: "solver_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_destination_id_fkey"
            columns: ["department_id", "destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "rides_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "rides_overnight_ack_by_fkey"
            columns: ["overnight_ack_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      sadran_assignments: {
        Row: {
          assigned_by: string | null
          created_at: string
          department_id: string
          id: string
          profile_id: string
          week_start: string | null
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          department_id: string
          id?: string
          profile_id: string
          week_start?: string | null
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          department_id?: string
          id?: string
          profile_id?: string
          week_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sadran_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_assignments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_assignments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_assignments_roster_fk"
            columns: ["department_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "department_members"
            referencedColumns: ["department_id", "profile_id"]
          },
        ]
      }
      sadran_digest_items: {
        Row: {
          created_at: string
          department_id: string
          id: string
          kind: string
          recipient_id: string
          request_id: string
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          kind: string
          recipient_id: string
          request_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          kind?: string
          recipient_id?: string
          request_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "sadran_digest_items_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_digest_items_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "sadran_digest_items_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_digest_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sadran_digest_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
        ]
      }
      siddur_versions: {
        Row: {
          department_id: string
          diff_summary: Json
          id: string
          notified_count: number
          published_at: string
          published_by: string
          snapshot: Json
          version_no: number
          week_start: string
        }
        Insert: {
          department_id: string
          diff_summary?: Json
          id?: string
          notified_count?: number
          published_at?: string
          published_by: string
          snapshot: Json
          version_no: number
          week_start: string
        }
        Update: {
          department_id?: string
          diff_summary?: Json
          id?: string
          notified_count?: number
          published_at?: string
          published_by?: string
          snapshot?: Json
          version_no?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "siddur_versions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "siddur_versions_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      solver_runs: {
        Row: {
          applied: boolean
          department_id: string
          duration_ms: number
          error: string | null
          finished_at: string
          id: string
          input_hash: string
          policy_version_id: string
          ran_by: string
          solver_version: string
          started_at: string
          state_fingerprint: string | null
          status: Database["public"]["Enums"]["solver_run_status"]
          summary: Json
          week_start: string
        }
        Insert: {
          applied?: boolean
          department_id: string
          duration_ms: number
          error?: string | null
          finished_at: string
          id?: string
          input_hash: string
          policy_version_id: string
          ran_by: string
          solver_version: string
          started_at: string
          state_fingerprint?: string | null
          status: Database["public"]["Enums"]["solver_run_status"]
          summary?: Json
          week_start: string
        }
        Update: {
          applied?: boolean
          department_id?: string
          duration_ms?: number
          error?: string | null
          finished_at?: string
          id?: string
          input_hash?: string
          policy_version_id?: string
          ran_by?: string
          solver_version?: string
          started_at?: string
          state_fingerprint?: string | null
          status?: Database["public"]["Enums"]["solver_run_status"]
          summary?: Json
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "solver_runs_policy_version_id_fkey"
            columns: ["policy_version_id"]
            isOneToOne: false
            referencedRelation: "policy_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solver_runs_ran_by_fkey"
            columns: ["ran_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solver_runs_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      text_fragments: {
        Row: {
          body: string
          created_at: string
          key: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          key: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          key?: string
          updated_at?: string
        }
        Relationships: []
      }
      unsent_change_reminders: {
        Row: {
          created_at: string
          department_id: string
          id: string
          last_reminded_at: string
          profile_id: string
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          last_reminded_at: string
          profile_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          last_reminded_at?: string
          profile_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "unsent_change_reminders_department_id_week_start_fkey"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
          {
            foreignKeyName: "unsent_change_reminders_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_group_members: {
        Row: {
          adults: number
          boosters: number
          child_seats: number
          chosen: boolean | null
          companions: string[]
          created_at: string
          depart_at: string
          department_id: string
          destination: string | null
          group_id: string
          id: string
          origin_name: string | null
          profile_id: string
          request_id: string
          return_at: string
          updated_at: string
          week_start: string
        }
        Insert: {
          adults?: number
          boosters?: number
          child_seats?: number
          chosen?: boolean | null
          companions?: string[]
          created_at?: string
          depart_at: string
          department_id: string
          destination?: string | null
          group_id: string
          id?: string
          origin_name?: string | null
          profile_id: string
          request_id: string
          return_at: string
          updated_at?: string
          week_start: string
        }
        Update: {
          adults?: number
          boosters?: number
          child_seats?: number
          chosen?: boolean | null
          companions?: string[]
          created_at?: string
          depart_at?: string
          department_id?: string
          destination?: string | null
          group_id?: string
          id?: string
          origin_name?: string | null
          profile_id?: string
          request_id?: string
          return_at?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_group_members_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "v_waitlist_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "waitlist_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_group_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_group_members_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_group_members_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "waitlist_group_members_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      waitlist_groups: {
        Row: {
          created_at: string
          day: string
          department_id: string
          ends_at: string
          id: string
          resolved_at: string | null
          resolved_by: string | null
          ride_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["waitlist_group_status"]
          updated_at: string
          version: number
          week_start: string
        }
        Insert: {
          created_at?: string
          day: string
          department_id: string
          ends_at: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          ride_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["waitlist_group_status"]
          updated_at?: string
          version?: number
          week_start: string
        }
        Update: {
          created_at?: string
          day?: string
          department_id?: string
          ends_at?: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          ride_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["waitlist_group_status"]
          updated_at?: string
          version?: number
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_groups_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      week_change_pending: {
        Row: {
          created_at: string
          id: string
        }
        Insert: {
          created_at?: string
          id?: string
        }
        Update: {
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      week_change_seq: {
        Row: {
          created_at: string
          department_id: string
          public_seq: number
          seq: number
          updated_at: string
          week_start: string
        }
        Insert: {
          created_at?: string
          department_id: string
          public_seq?: number
          seq?: number
          updated_at?: string
          week_start: string
        }
        Update: {
          created_at?: string
          department_id?: string
          public_seq?: number
          seq?: number
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "week_change_seq_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      week_stats: {
        Row: {
          active_hours: number
          cancelled: number
          capacity_hours: number
          computed_at: string
          created_at: string
          department_id: string
          distinct_people: number
          granted: number
          rides: number
          total_requests: number
          unmet: number
          updated_at: string
          week_start: string
        }
        Insert: {
          active_hours?: number
          cancelled?: number
          capacity_hours?: number
          computed_at?: string
          created_at?: string
          department_id: string
          distinct_people?: number
          granted?: number
          rides?: number
          total_requests?: number
          unmet?: number
          updated_at?: string
          week_start: string
        }
        Update: {
          active_hours?: number
          cancelled?: number
          capacity_hours?: number
          computed_at?: string
          created_at?: string
          department_id?: string
          distinct_people?: number
          granted?: number
          rides?: number
          total_requests?: number
          unmet?: number
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "week_stats_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: true
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      weekday_labels: {
        Row: {
          created_at: string
          dow: number
          long_he: string
          short_he: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          dow: number
          long_he: string
          short_he: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dow?: number
          long_he?: string
          short_he?: string
          updated_at?: string
        }
        Relationships: []
      }
      weeks: {
        Row: {
          close_at: string
          created_at: string
          department_id: string
          open_at: string
          opened_by: string | null
          phase: Database["public"]["Enums"]["week_phase"]
          publish_at: string
          publish_reminder_sent_at: string | null
          published_at: string | null
          published_days: string[]
          published_version_id: string | null
          settings_overrides: Json
          travel_refreshed_at: string | null
          updated_at: string
          week_start: string
        }
        Insert: {
          close_at: string
          created_at?: string
          department_id: string
          open_at: string
          opened_by?: string | null
          phase?: Database["public"]["Enums"]["week_phase"]
          publish_at: string
          publish_reminder_sent_at?: string | null
          published_at?: string | null
          published_days?: string[]
          published_version_id?: string | null
          settings_overrides?: Json
          travel_refreshed_at?: string | null
          updated_at?: string
          week_start: string
        }
        Update: {
          close_at?: string
          created_at?: string
          department_id?: string
          open_at?: string
          opened_by?: string | null
          phase?: Database["public"]["Enums"]["week_phase"]
          publish_at?: string
          publish_reminder_sent_at?: string | null
          published_at?: string | null
          published_days?: string[]
          published_version_id?: string | null
          settings_overrides?: Json
          travel_refreshed_at?: string | null
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weeks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weeks_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weeks_published_version_fk"
            columns: ["published_version_id"]
            isOneToOne: false
            referencedRelation: "siddur_versions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      car_checklist_status: {
        Row: {
          car_id: string | null
          checklist_id: string | null
          completed_at: string | null
          completed_by: string | null
          department_id: string | null
          failures: Json | null
          green: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "car_checklists_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_checklists_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklists_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_checklists_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      car_current_km: {
        Row: {
          car_id: string | null
          department_id: string | null
          kind: Database["public"]["Enums"]["car_odometer_kind"] | null
          km: number | null
          recorded_at: string | null
          recorded_by: string | null
        }
        Relationships: [
          {
            foreignKeyName: "car_odometer_readings_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "car_odometer_readings_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_odometer_readings_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "car_odometer_readings_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_guide_missing: {
        Row: {
          car_id: string | null
          department_id: string | null
          position: number | null
          title: string | null
          topic_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cars_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_board_rides: {
        Row: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_destination_id_fkey"
            columns: ["department_id", "destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "rides_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "rides_overnight_ack_by_fkey"
            columns: ["overnight_ack_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      v_car_locations: {
        Row: {
          away_from: string | null
          away_until: string | null
          car_id: string | null
          department_id: string | null
          leaving_ride_id: string | null
          location_id: string | null
          location_name: string | null
          overnight_acknowledged: boolean | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "rides_car_id_fkey"
            columns: ["car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rides_destination_id_fkey"
            columns: ["department_id", "location_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "rides_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      v_my_requests: {
        Row: {
          arrive_by: string | null
          car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          car_name: string | null
          changed_since_solve: boolean | null
          child_names: string[] | null
          companions: Json | null
          depart_anchor: Database["public"]["Enums"]["time_anchor"] | null
          depart_at: string | null
          department_id: string | null
          destination: string | null
          driver_name: string | null
          ends_at: string | null
          guest_passenger_names: string[] | null
          is_late: boolean | null
          kept_return_at: string | null
          leave_dest_at: string | null
          leg: Database["public"]["Enums"]["ride_leg"] | null
          license_plate: string | null
          needs_car_at_destination: boolean | null
          needs_driver: boolean | null
          one_way_car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id: string | null
          origin_name: string | null
          origin_text: string | null
          original_depart_at: string | null
          original_return_at: string | null
          pending_proposal_expires_at: string | null
          pending_proposal_id: string | null
          pending_proposal_reason: string | null
          pending_proposal_type:
            | Database["public"]["Enums"]["proposal_type"]
            | null
          preferred_car_id: string | null
          request_id: string | null
          requester_id: string | null
          return_anchor: Database["public"]["Enums"]["time_anchor"] | null
          return_at: string | null
          ride_description: string | null
          ride_destination: string | null
          ride_id: string | null
          ride_origin: string | null
          ride_status: Database["public"]["Enums"]["ride_status"] | null
          ride_type_name: string | null
          role: Database["public"]["Enums"]["ride_role"] | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          starts_at: string | null
          status: Database["public"]["Enums"]["request_status"] | null
          status_reason: string | null
          stops: Json | null
          trip_shape: Database["public"]["Enums"]["trip_shape"] | null
          trip_type: Database["public"]["Enums"]["trip_type"] | null
          turnaround_override_minutes: number | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requests_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "requests_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "requests_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      v_request_template_suggestions: {
        Row: {
          adults: number | null
          arrive_by: string | null
          boosters: number | null
          child_ids: string[] | null
          child_seats: number | null
          companion_ids: string[] | null
          depart_anchor: Database["public"]["Enums"]["time_anchor"] | null
          depart_at: string | null
          depart_dow: number | null
          depart_time: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          destination_text: string | null
          duration_locked: boolean | null
          flex_depart_early: string | null
          flex_depart_late: string | null
          flex_return_early: string | null
          flex_return_late: string | null
          guest_passenger_names: string[] | null
          has_luggage: boolean | null
          keep_car_at_destination: boolean | null
          leave_dest_at: string | null
          needs_car_at_destination: boolean | null
          needs_tow_hitch: boolean | null
          notes: string | null
          one_way_car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id: string | null
          origin_name: string | null
          origin_text: string | null
          planned_date: string | null
          planned_until: string | null
          preferred_car_id: string | null
          repeat_every_weeks: number | null
          return_anchor: Database["public"]["Enums"]["time_anchor"] | null
          return_at: string | null
          return_dow: number | null
          return_time: string | null
          ride_description: string | null
          ride_type_id: string | null
          ride_type_name: string | null
          schedule: Database["public"]["Enums"]["template_schedule"] | null
          stops: Json | null
          template_id: string | null
          trip_shape: Database["public"]["Enums"]["trip_shape"] | null
          trip_type: Database["public"]["Enums"]["trip_type"] | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_templates_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_destination_id_fkey"
            columns: ["department_id", "destination_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_templates_origin_id_fkey"
            columns: ["department_id", "origin_id"]
            isOneToOne: false
            referencedRelation: "destinations"
            referencedColumns: ["department_id", "id"]
          },
          {
            foreignKeyName: "request_templates_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "car_guide_missing"
            referencedColumns: ["car_id"]
          },
          {
            foreignKeyName: "request_templates_preferred_car_id_fkey"
            columns: ["preferred_car_id"]
            isOneToOne: false
            referencedRelation: "cars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_templates_ride_type_id_fkey"
            columns: ["department_id", "ride_type_id"]
            isOneToOne: false
            referencedRelation: "ride_types"
            referencedColumns: ["department_id", "id"]
          },
        ]
      }
      v_ride_car_neighbours: {
        Row: {
          next_gap_minutes: number | null
          next_kind: string | null
          next_name: string | null
          next_people: string[] | null
          next_ride_id: string | null
          next_starts_at: string | null
          next_tight: boolean | null
          prev_ends_at: string | null
          prev_gap_minutes: number | null
          prev_kind: string | null
          prev_name: string | null
          prev_people: string[] | null
          prev_ride_id: string | null
          prev_tight: boolean | null
          ride_id: string | null
          threshold_minutes: number | null
        }
        Relationships: []
      }
      v_waitlist_groups: {
        Row: {
          created_at: string | null
          day: string | null
          department_id: string | null
          ends_at: string | null
          id: string | null
          members: Json | null
          resolved_at: string | null
          resolved_by: string | null
          ride_id: string | null
          starts_at: string | null
          status: Database["public"]["Enums"]["waitlist_group_status"] | null
          updated_at: string | null
          version: number | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_groups_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_board_rides"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_car_locations"
            referencedColumns: ["leaving_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_my_requests"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["next_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["prev_ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_ride_id_fkey"
            columns: ["ride_id"]
            isOneToOne: false
            referencedRelation: "v_ride_car_neighbours"
            referencedColumns: ["ride_id"]
          },
          {
            foreignKeyName: "waitlist_groups_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
      v_week_summary: {
        Row: {
          department_id: string | null
          request_count: number | null
          ride_type: string | null
          status: Database["public"]["Enums"]["request_status"] | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requests_week_fk"
            columns: ["department_id", "week_start"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["department_id", "week_start"]
          },
        ]
      }
    }
    Functions: {
      _alternative_vars: {
        Args: { p_department_id: string; p_payload: Json }
        Returns: Json
      }
      _and_list: { Args: { p_items: string[] }; Returns: string }
      _apply_alternative: { Args: { p_proposal_id: string }; Returns: string }
      _apply_chain: {
        Args: { p_plan: Json; p_ride_id: string }
        Returns: undefined
      }
      _apply_or_wait: {
        Args: { p_proposal_id: string; p_silent?: boolean }
        Returns: Json
      }
      _apply_proposal_group: {
        Args: { p_proposal_id: string }
        Returns: boolean
      }
      _apply_reservation_answer: {
        Args: {
          p_action: string
          p_from: string
          p_res: string
          p_ride: string
          p_until: string
        }
        Returns: undefined
      }
      _apply_series_span: {
        Args: { p_car_id: string; p_request_id: string; p_span: Json }
        Returns: string
      }
      _ask_plan_at: { Args: { p_day: string; p_hhmm: string }; Returns: string }
      _ask_plan_fingerprint: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string
      }
      _ask_plan_guard: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: undefined
      }
      _ask_plan_history: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      _ask_plan_hours: {
        Args: { p_day: string; p_end: string; p_start: string; p_step: Json }
        Returns: {
          e: string
          s: string
        }[]
      }
      _ask_plan_raw_week: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      _ask_plan_rides_view: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      _ask_plan_served: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string[]
      }
      _ask_plan_step: {
        Args: {
          p_accept: string[]
          p_department_id: string
          p_step: Json
          p_week_start: string
        }
        Returns: Json
      }
      _ask_plan_waiting_count: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: number
      }
      _ask_request_overlap: {
        Args: {
          p_depart_at: string
          p_request_id: string
          p_requester_id: string
          p_return_at: string
        }
        Returns: undefined
      }
      _ask_to_join_ride_label: { Args: { p_ride_id: string }; Returns: string }
      _assert_person_free: {
        Args: {
          p_exclude_request?: string
          p_exclude_ride?: string
          p_include_draft?: boolean
          p_profile_id: string
          p_span: unknown
        }
        Returns: undefined
      }
      _assert_shift_places: {
        Args: { p_department_id: string; p_payload: Json; p_request_id: string }
        Returns: undefined
      }
      _audit_txid: { Args: never; Returns: number }
      _auto_approve_free_car:
        | {
            Args: {
              p_after: string
              p_end: string
              p_is_one_way: boolean
              p_pref: string
              p_request_id: string
              p_turnaround: string
            }
            Returns: string
          }
        | {
            Args: {
              p_after: string
              p_before_waived: boolean
              p_end: string
              p_is_one_way: boolean
              p_only: string
              p_pref: string
              p_request_id: string
              p_turnaround: string
            }
            Returns: string
          }
      _board_hold_applies: {
        Args: {
          _department_id: string
          _event: Database["public"]["Enums"]["notification_event"]
          _recipient: string
          _week_start: string
        }
        Returns: boolean
      }
      _board_rows_build: {
        Args: { p_leg_depts: string[]; p_ride_ids: string[] }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      _board_week_lock: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: undefined
      }
      _can_edit_car_maintenance: {
        Args: { p_car_id: string }
        Returns: boolean
      }
      _car_free_for_request: {
        Args: { p_at_origin: string; p_car: string; p_request: string }
        Returns: boolean
      }
      _car_last_km: { Args: { p_car_id: string }; Returns: number }
      _car_mileage_estimate: {
        Args: { p_department_id: string; p_week_start: string; p_weeks: number }
        Returns: {
          car_id: string
          km: number
        }[]
      }
      _car_mileage_readings: {
        Args: { p_department_id: string; p_week_start: string; p_weeks: number }
        Returns: {
          car_id: string
          km: number
          usable: boolean
        }[]
      }
      _car_task_label: {
        Args: {
          p_kind: Database["public"]["Enums"]["car_task_kind"]
          p_note: string
        }
        Returns: string
      }
      _car_task_notice_tasks: { Args: { p_ride_id: string }; Returns: string }
      _car_tasks_for_profile: {
        Args: { p_now: string; p_profile_id: string }
        Returns: {
          car_id: string
          car_name: string
          department_id: string
          kind: Database["public"]["Enums"]["car_task_kind"]
          note: string
          requested_at: string
          requested_by: string
          requested_by_name: string
          ride_ends_at: string
          ride_id: string
          ride_starts_at: string
          task_id: string
          window_ends_at: string
          window_starts_at: string
        }[]
      }
      _chain_variant: {
        Args: { p_chained: string; p_route: Json; p_side: string }
        Returns: Json
      }
      _clear_riders_off_route: {
        Args: { p_list: Json; p_request_id: string }
        Returns: undefined
      }
      _close_request: { Args: { p_request_id: string }; Returns: string[] }
      _complete_car_tasks: {
        Args: {
          p_by: string
          p_car_id: string
          p_care_event_id?: string
          p_kind: Database["public"]["Enums"]["car_task_kind"]
          p_odometer_id?: string
        }
        Returns: number
      }
      _convert_to_alternative: {
        Args: { p_dep: string; p_request_id: string; p_ret: string }
        Returns: string
      }
      _day_car_swap_authorize: {
        Args: {
          p_actor: string
          p_car_a: string
          p_car_b: string
          p_day: string
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      _day_car_swap_chain_breaks: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_moved: string[]
        }
        Returns: Json
      }
      _day_car_swap_close_set: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_department_id: string
          p_ride_ids: string[]
        }
        Returns: string[]
      }
      _day_car_swap_closure_blockers: {
        Args: { p_ride_ids: string[] }
        Returns: Json
      }
      _day_car_swap_day_ride_ids: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_department_id: string
          p_week_start: string
        }
        Returns: string[]
      }
      _day_car_swap_expand_whole: {
        Args: { p_ride_ids: string[] }
        Returns: string[]
      }
      _day_car_swap_fingerprint: {
        Args: { p_ride_ids: string[] }
        Returns: string
      }
      _day_car_swap_notices: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_day_ride_ids: string[]
        }
        Returns: Json
      }
      _day_car_swap_overlap_blockers: {
        Args: { p_car_a: string; p_car_b: string; p_ride_ids: string[] }
        Returns: Json
      }
      _day_car_swap_physical_blockers: {
        Args: { p_car_a: string; p_car_b: string; p_ride_ids: string[] }
        Returns: Json
      }
      _day_car_swap_private_car_blockers: {
        Args: { p_actor: string; p_car_a: string; p_car_b: string }
        Returns: Json
      }
      _day_car_swap_ride_days: {
        Args: { p_ride_ids: string[] }
        Returns: string[]
      }
      _day_car_swap_ride_ids_from: {
        Args: { p_from: string; p_ride_ids: string[]; p_until: string }
        Returns: string[]
      }
      _day_car_swap_rides_json: {
        Args: { p_ride_ids: string[] }
        Returns: Json
      }
      _day_car_swap_seat_skips: {
        Args: { p_car_a: string; p_car_b: string; p_ride_ids: string[] }
        Returns: string[]
      }
      _day_car_swap_series_day_blockers: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_ride_ids: string[]
        }
        Returns: Json
      }
      _day_car_swap_series_ids: {
        Args: { p_ride_ids: string[] }
        Returns: string[]
      }
      _day_car_swap_series_json: {
        Args: { p_series_ids: string[] }
        Returns: Json
      }
      _day_car_swap_split_series: {
        Args: { p_day: string; p_series_id: string }
        Returns: undefined
      }
      _draft_hold_conflict: {
        Args: {
          p_car: string
          p_exempt: string[]
          p_from: string
          p_until: string
        }
        Returns: boolean
      }
      _drive_from: {
        Args: { p_base: number; p_start: number; p_win: Json }
        Returns: number
      }
      _drive_from_arr: {
        Args: {
          p_base: number
          p_start: number
          we: number[]
          wp: number[]
          ws: number[]
        }
        Returns: number
      }
      _drive_mins_from_arr: {
        Args: {
          p_base: number
          p_f: number
          p_start: number
          we: number[]
          wp: number[]
          ws: number[]
        }
        Returns: number
      }
      _drive_mins_until_arr: {
        Args: {
          p_base: number
          p_end: number
          p_f: number
          we: number[]
          wp: number[]
          ws: number[]
        }
        Returns: number
      }
      _drive_minutes_from: {
        Args: { p_base: number; p_margin: number; p_start: number; p_win: Json }
        Returns: number
      }
      _drive_minutes_until: {
        Args: { p_base: number; p_end: number; p_margin: number; p_win: Json }
        Returns: number
      }
      _drive_until: {
        Args: { p_base: number; p_end: number; p_win: Json }
        Returns: number
      }
      _drive_until_arr: {
        Args: {
          p_base: number
          p_end: number
          we: number[]
          wp: number[]
          ws: number[]
        }
        Returns: number
      }
      _drive_win_arrays: {
        Args: { p_win: Json }
        Returns: Record<string, unknown>
      }
      _drive_windows: {
        Args: { p_department_id: string; p_from: string; p_to: string }
        Returns: Json
      }
      _driver_choice: { Args: { p_key: string; p_ride: string }; Returns: Json }
      _driver_not_assignable: {
        Args: { p_person: string; p_reason: string }
        Returns: undefined
      }
      _dt_label: { Args: { p_at: string }; Returns: string }
      _duration_lock_shape_ok: {
        Args: {
          p_dep_early: string
          p_dep_late: string
          p_depart: string
          p_ret_early: string
          p_ret_late: string
          p_return: string
          p_series_id: string
          p_trip_type: Database["public"]["Enums"]["trip_type"]
        }
        Returns: boolean
      }
      _edit_car_blocker: {
        Args: { p_car: string; p_from: string; p_me: string; p_to: string }
        Returns: Json
      }
      _edit_series_request: { Args: { payload: Json }; Returns: Json }
      _extend_request_to_series: { Args: { payload: Json }; Returns: Json }
      _fit_ride_to_its_legs: { Args: { p_ride_id: string }; Returns: boolean }
      _flex_floor: { Args: { i: string }; Returns: string }
      _flex_minutes_json: { Args: { p: string }; Returns: Json }
      _flush_held_notices: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_skip: string[]
          p_week_start: string
        }
        Returns: number
      }
      _frag: { Args: { _key: string; _vars?: Json }; Returns: string }
      _freed_car_kept_out: { Args: never; Returns: boolean }
      _freed_cause_note: { Args: { p_offer_id: string }; Returns: string }
      _freed_offer_hours: {
        Args: { p_offer_id: string; p_request_ids: string[] }
        Returns: string
      }
      _freed_tight_note: { Args: { p_ride_id: string }; Returns: string }
      _guest_edit_stays: {
        Args: {
          p_depart_at: string
          p_needs_car: boolean
          p_one_way_mode: Database["public"]["Enums"]["leg_car_mode"]
          p_origin_id: string
          p_origin_text: string
          p_request_id: string
          p_return_at: string
          p_trip_shape: Database["public"]["Enums"]["trip_shape"]
          p_trip_type: Database["public"]["Enums"]["trip_type"]
          payload: Json
        }
        Returns: boolean
      }
      _held_request_view: { Args: { p_request: string }; Returns: Json }
      _held_ride_view: { Args: { p_ride: string }; Returns: Json }
      _held_tagged: { Args: { p_data: Json }; Returns: Json }
      _held_view_of_row: {
        Args: { p_kind: string; p_row: Json }
        Returns: Json
      }
      _held_views_equal: { Args: { a: Json; b: Json }; Returns: boolean }
      _hhmm: { Args: { _at: string }; Returns: string }
      _hold_notice: {
        Args: {
          _data: Json
          _dedupe_key: string
          _department_id: string
          _event: Database["public"]["Enums"]["notification_event"]
          _recipient: string
          _vars: Json
          _week_start: string
        }
        Returns: undefined
      }
      _host_edit_guest_reason: { Args: { p_code: string }; Returns: string }
      _host_edit_resize: {
        Args: {
          p_depart_at: string
          p_needs_car: boolean
          p_one_way_mode: Database["public"]["Enums"]["leg_car_mode"]
          p_origin_id: string
          p_origin_text: string
          p_request_id: string
          p_return_at: string
          p_trip_shape: Database["public"]["Enums"]["trip_shape"]
          p_trip_type: Database["public"]["Enums"]["trip_type"]
          payload: Json
        }
        Returns: Json
      }
      _is_ride_editor: {
        Args: { p_actor: string; p_department: string; p_owner: string }
        Returns: boolean
      }
      _joiner_times: {
        Args: {
          _leg: Database["public"]["Enums"]["ride_leg"]
          _request_id: string
          _ride_id: string
        }
        Returns: Record<string, unknown>
      }
      _keep_guests_after_host_edit: {
        Args: { p_guests: Json; p_host: string; p_host_reason: string }
        Returns: Json
      }
      _keep_request_stops: {
        Args: { p_request_id: string; p_ride_id: string }
        Returns: undefined
      }
      _kept_stop_line: { Args: { p_ride_id: string }; Returns: string }
      _link_typed_places: {
        Args: { p_department_id: string; p_place_id?: string }
        Returns: number
      }
      _long_detour_mode: { Args: { p_allow: boolean }; Returns: undefined }
      _maintenance_conflict_detail: {
        Args: { p_car_id: string; p_from: string; p_to: string }
        Returns: string
      }
      _maintenance_over_rides: {
        Args: {
          p_car: string
          p_end: string
          p_old_end?: string
          p_old_start?: string
          p_start: string
        }
        Returns: undefined
      }
      _maintenance_quarter_ceil: { Args: { p_t: string }; Returns: string }
      _maintenance_quarter_floor: { Args: { p_t: string }; Returns: string }
      _may_set_driver_from_people: {
        Args: { p_actor: string; p_ride: string }
        Returns: boolean
      }
      _may_use_ownerless_car: {
        Args: { p_car: string; p_person: string }
        Returns: boolean
      }
      _member_merge_check: {
        Args: {
          p_request_id: string
          p_ride_id: string
          p_source_ride_id: string
        }
        Returns: Json
      }
      _merge_chain_plan: {
        Args: {
          p_leg?: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      _merge_check: {
        Args: {
          p_leg?: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      _merge_error_code: { Args: { _err: string }; Returns: string }
      _merge_fixed_hour_break: {
        Args: { p_ra: Json; p_rb: Json; p_ride_id: string }
        Returns: Json
      }
      _merge_guest_swapped: {
        Args: { p_request_id: string; p_ride_id: string }
        Returns: boolean
      }
      _merge_preview_core: {
        Args: {
          p_leg?: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      _merge_skipped_stops: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
          p_ride_id: string
        }
        Returns: string[]
      }
      _merge_union_legs: { Args: { _new: Json; _old: Json }; Returns: Json }
      _merge_window_conflict: {
        Args: { _new_end: string; _new_start: string; _ride_id: string }
        Returns: boolean
      }
      _merge_window_conflict_side: {
        Args: { _new_end: string; _new_start: string; _ride_id: string }
        Returns: string
      }
      _notice_is_unpublished_outcome: {
        Args: {
          _caller_days: string
          _data: Json
          _department_id: string
          _event: Database["public"]["Enums"]["notification_event"]
          _recipient: string
          _week_start: string
        }
        Returns: boolean
      }
      _notified_now: {
        Args: { p_recipient: string; p_ride?: string; p_variant?: string }
        Returns: boolean
      }
      _notify_car_task_done: { Args: { p_task_id: string }; Returns: undefined }
      _notify_companions_ride_cancelled: {
        Args: { p_by: string; p_request_ids: string[]; p_ride_id: string }
        Returns: undefined
      }
      _notify_host_resize_guests: {
        Args: {
          p_guests: Json
          p_old_ends: string
          p_old_starts: string
          p_ride_id: string
        }
        Returns: undefined
      }
      _notify_inbox_only: {
        Args: {
          p_data: Json
          p_dedupe: string
          p_department: string
          p_event: Database["public"]["Enums"]["notification_event"]
          p_recipient: string
          p_vars: Json
        }
        Returns: string
      }
      _notify_off_route_riders: {
        Args: { p_ride_id: string }
        Returns: undefined
      }
      _notify_private_car_owners: {
        Args: { p_car: string; p_ride: string }
        Returns: undefined
      }
      _notify_request_closed:
        | {
            Args: { p_reason: string; p_request_id: string }
            Returns: undefined
          }
        | {
            Args: {
              p_off_ride_driver: string
              p_reason: string
              p_request_id: string
            }
            Returns: undefined
          }
      _notify_request_edited_by_manager:
        | { Args: { p_actor: string; p_request: string }; Returns: undefined }
        | {
            Args: { p_actor: string; p_car_line: string; p_request: string }
            Returns: boolean
          }
      _notify_request_withdrawn: {
        Args: { p_actor: string; p_request: string }
        Returns: undefined
      }
      _notify_requests_cancelled_by: {
        Args: { p_actor: string; p_requests: string[]; p_ride: string }
        Returns: undefined
      }
      _notify_ride_car_changed: {
        Args: { p_actor: string; p_old_car: string; p_ride: string }
        Returns: undefined
      }
      _notify_ride_edited:
        | { Args: { p_before: Json; p_request: string }; Returns: undefined }
        | {
            Args: { p_before: Json; p_request: string; p_skip: string[] }
            Returns: undefined
          }
      _notify_rider_left: {
        Args: {
          p_day: string
          p_dedupe: string
          p_leaver_name: string
          p_recipient: string
          p_ride_id: string
          p_route: string
        }
        Returns: undefined
      }
      _notify_short_turnaround: {
        Args: {
          p_actor: string
          p_car: string
          p_end: string
          p_exclude: string
        }
        Returns: undefined
      }
      _notify_short_turnaround_before: {
        Args: {
          p_actor: string
          p_car: string
          p_exclude: string
          p_start: string
        }
        Returns: undefined
      }
      _notify_unpublished_after_close: {
        Args: {
          p_close_at: string
          p_department_id: string
          p_week_start: string
        }
        Returns: undefined
      }
      _off_route_riders: {
        Args: { p_removed?: Json; p_ride_id: string }
        Returns: {
          leg: Database["public"]["Enums"]["ride_leg"]
          name: string
          place: string
          recipients: string[]
          request_id: string
          rider_key: string
        }[]
      }
      _offer_freed_after_edit: {
        Args: { p_request: string }
        Returns: undefined
      }
      _offer_freed_slot: { Args: { p_ride_id: string }; Returns: string }
      _offer_freed_time: {
        Args: {
          p_car_id: string
          p_exclude?: string
          p_from: string
          p_kept: boolean
          p_kind: string
          p_place: string
          p_ride_id: string
          p_to: string
        }
        Returns: string
      }
      _person_busy_mode: { Args: { p_allow: boolean }; Returns: undefined }
      _person_busy_rides: {
        Args: {
          p_exclude_request?: string
          p_exclude_ride?: string
          p_include_draft?: boolean
          p_profile_id: string
          p_span: unknown
        }
        Returns: {
          ride_id: string
          span: unknown
        }[]
      }
      _place_minutes: {
        Args: {
          p_from_id: string
          p_from_text: string
          p_to_id: string
          p_to_text: string
        }
        Returns: number
      }
      _place_travel_for_week: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          destination_id: string
          distance_km: number
          origin_id: string
          source: string
          travel_minutes: number
        }[]
      }
      _proposal_apply_trial: {
        Args: { p_proposal_id: string }
        Returns: string
      }
      _proposal_blockers: { Args: { p_proposal_id: string }; Returns: string[] }
      _proposal_car_conflicts: {
        Args: { p_proposal_id: string }
        Returns: Json
      }
      _proposal_car_holds: {
        Args: {
          p_payload: Json
          p_type: Database["public"]["Enums"]["proposal_type"]
        }
        Returns: {
          car_id: string
          from_at: string
          to_at: string
        }[]
      }
      _proposal_holds_ride: {
        Args: { p: Database["public"]["Tables"]["proposals"]["Row"] }
        Returns: boolean
      }
      _publish_ride_line:
        | { Args: { p_request_id: string; p_ride_id: string }; Returns: string }
        | {
            Args: { p_request_id: string; p_ride_id: string; p_viewer: string }
            Returns: string
          }
      _publish_ride_line_core: {
        Args: { p_request_id: string; p_ride_id: string; p_viewer: string }
        Returns: string
      }
      _publish_waiting_leg_line: {
        Args: { p_leg: string; p_request_id: string }
        Returns: string
      }
      _refresh_car_task_notices: {
        Args: { p_car_id: string }
        Returns: undefined
      }
      _release_guests_off_route: {
        Args: { p_request_id: string }
        Returns: number
      }
      _request_booked_times: {
        Args: { p_request: string }
        Returns: {
          dep: string
          ret: string
        }[]
      }
      _request_fallback_from_payload: {
        Args: {
          p_current: Database["public"]["Enums"]["request_fallback"]
          p_payload: Json
        }
        Returns: Database["public"]["Enums"]["request_fallback"]
      }
      _request_is_ride_guest: {
        Args: { p_request: string; p_ride: string }
        Returns: boolean
      }
      _request_people_to_ride_passengers: {
        Args: { p_actor: string; p_request_id: string; p_ride_id: string }
        Returns: undefined
      }
      _request_person_keys: {
        Args: { p_request_id: string }
        Returns: string[]
      }
      _request_rider_places: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          q: Database["public"]["Tables"]["requests"]["Row"]
        }
        Returns: {
          a_id: string
          a_text: string
          b_id: string
          b_text: string
          ra_id: string
          ra_text: string
          rb_id: string
          rb_text: string
        }[]
      }
      _request_riders_json: { Args: { p_request_id: string }; Returns: Json }
      _request_save_unchanged: {
        Args: {
          p_depart_at: string
          p_needs_car: boolean
          p_one_way_mode: Database["public"]["Enums"]["leg_car_mode"]
          p_origin_id: string
          p_origin_text: string
          p_placement_only?: boolean
          p_request_id: string
          p_return_at: string
          p_trip_shape: Database["public"]["Enums"]["trip_shape"]
          p_trip_type: Database["public"]["Enums"]["trip_type"]
          payload: Json
        }
        Returns: boolean
      }
      _reservation_answers: { Args: never; Returns: Json }
      _reservation_question: {
        Args: { p_from: string; p_res: string; p_until: string }
        Returns: Json
      }
      _restore_original_main: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      _ride_edit_capture: { Args: { p_request: string }; Returns: undefined }
      _ride_edit_lines: { Args: { a: Json; b: Json }; Returns: string[] }
      _ride_edit_notice_applies: { Args: never; Returns: boolean }
      _ride_edit_pending: { Args: never; Returns: boolean }
      _ride_edit_snapshot: { Args: { p_request: string }; Returns: Json }
      _ride_fp: {
        Args: { p_ride_id: string; p_status?: string }
        Returns: string
      }
      _ride_fp_legacy: {
        Args: { p_ride_id: string; p_status?: string }
        Returns: string
      }
      _ride_fp_matches: {
        Args: { p_ride_id: string; p_stored: string }
        Returns: boolean
      }
      _ride_has_rider_spans: {
        Args: { p_ride_id: string; p_with_passengers?: boolean }
        Returns: boolean
      }
      _ride_kept_unneeded_names: {
        Args: { p_ride_id: string }
        Returns: string[]
      }
      _ride_leg_fits_along: {
        Args: {
          p_car_id: string
          p_extra: Json
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
          p_with_passengers?: boolean
        }
        Returns: boolean
      }
      _ride_leg_fits_with_guest: {
        Args: {
          p_car_id: string
          p_extra: Json
          p_guest: string
          p_guest_leg: Database["public"]["Enums"]["ride_leg"]
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
        }
        Returns: boolean
      }
      _ride_leg_riders: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
          p_with_passengers?: boolean
        }
        Returns: Json
      }
      _ride_matching_leg: {
        Args: { p_request_id: string; p_ride_id: string }
        Returns: Database["public"]["Enums"]["ride_leg"]
      }
      _ride_matching_request: {
        Args: { p_person_id: string; p_ride_id: string }
        Returns: string
      }
      _ride_member_may_move: {
        Args: { p_actor: string; p_ride: string }
        Returns: boolean
      }
      _ride_moved_by_member: {
        Args: { p_agreed: boolean; p_before: Json; p_ride_id: string }
        Returns: undefined
      }
      _ride_other_names: {
        Args: { p_ride_id: string; p_viewer: string }
        Returns: string
      }
      _ride_owner_id: { Args: { p_ride_id: string }; Returns: string }
      _ride_people_fit: { Args: { p_ride_id: string }; Returns: boolean }
      _ride_person_ids: {
        Args: { p_ride_id: string }
        Returns: {
          pid: string
        }[]
      }
      _ride_person_time_lines: {
        Args: { p_after: Json; p_before: Json }
        Returns: string[]
      }
      _ride_person_times: { Args: { p_ride_id: string }; Returns: Json }
      _ride_route: {
        Args: { p_ride_id: string }
        Returns: {
          eta: string
          kind: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string
          place_text: string
          position: number
          request_id: string
        }[]
      }
      _ride_route_rush: { Args: { p_ride_id: string }; Returns: Json }
      _ride_route_shown: { Args: { p_ride_id: string }; Returns: Json }
      _ride_route_visible: { Args: { p_ride_id: string }; Returns: boolean }
      _ride_route_with:
        | {
            Args: {
              p_extra_leg?: Database["public"]["Enums"]["ride_leg"]
              p_extra_request?: string
              p_ride_id: string
            }
            Returns: {
              eta: string
              kind: string
              leg: Database["public"]["Enums"]["ride_leg"]
              place_id: string
              place_text: string
              position: number
              refused: string
              request_id: string
            }[]
          }
        | {
            Args: {
              p_chain: Json
              p_extra_leg: Database["public"]["Enums"]["ride_leg"]
              p_extra_request: string
              p_ride_id: string
            }
            Returns: {
              eta: string
              kind: string
              leg: Database["public"]["Enums"]["ride_leg"]
              place_id: string
              place_text: string
              position: number
              refused: string
              request_id: string
            }[]
          }
      _ride_rows_build_into: { Args: { p_ids: string[] }; Returns: undefined }
      _ride_rows_flush: { Args: never; Returns: undefined }
      _ride_rows_mark: { Args: { p_ids: string[] }; Returns: undefined }
      _ride_rows_mark_car_week: {
        Args: {
          p_car_id: string
          p_department_id: string
          p_week_start: string
        }
        Returns: undefined
      }
      _ride_rows_mark_department: {
        Args: { p_department_id: string }
        Returns: undefined
      }
      _ride_rows_mark_requests: {
        Args: { p_request_ids: string[] }
        Returns: undefined
      }
      _ride_rows_not_archived: { Args: { p_ids: string[] }; Returns: string[] }
      _ride_seat_dupes: {
        Args: {
          p_guests?: Json
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
        }
        Returns: Json
      }
      _ride_shorten_car_fits: {
        Args: { p_car_id: string; p_request_id: string }
        Returns: boolean
      }
      _ride_shorten_parties_json: {
        Args: {
          p_car_id: string
          p_department_id: string
          p_ends_at: string
          p_exclude_ride: string
          p_requester: string
          p_starts_at: string
          p_week_start: string
        }
        Returns: Json
      }
      _ride_shorten_plan: {
        Args: {
          p_car_id: string
          p_department_id: string
          p_ends_at: string
          p_exclude_ride: string
          p_requester: string
          p_starts_at: string
          p_week_start: string
        }
        Returns: {
          askable: boolean
          driver_id: string
          driver_name: string
          end_option: string
          ends_at: string
          ride_id: string
          ride_version: number
          start_option: string
          starts_at: string
        }[]
      }
      _ride_shorten_request: {
        Args: { p_request_id: string }
        Returns: {
          adults: number
          arrive_by: string | null
          boosters: number
          changed_since_solve: boolean
          child_seats: number
          created_at: string
          depart_anchor: Database["public"]["Enums"]["time_anchor"]
          depart_at: string | null
          department_id: string
          destination_id: string | null
          destination_text: string | null
          duration_locked: boolean
          fallback: Database["public"]["Enums"]["request_fallback"]
          filed_by: string
          flex_depart_early: string
          flex_depart_late: string
          flex_return_early: string
          flex_return_late: string
          freed_slot_opt_out: boolean
          guest_passenger_names: string[]
          has_luggage: boolean
          id: string
          is_late: boolean
          join_ride_id: string | null
          keep_car_at_destination: boolean
          kept_return_at: string | null
          leave_dest_at: string | null
          luggage_waived_at: string | null
          luggage_waived_by: string | null
          manual_boost: number
          manual_boost_reason: string | null
          needs_car_at_destination: boolean
          needs_tow_hitch: boolean
          notes: string | null
          one_way_car_mode: Database["public"]["Enums"]["leg_car_mode"] | null
          origin_id: string | null
          origin_text: string | null
          original_depart_at: string | null
          original_return_at: string | null
          plan_b_parent_id: string | null
          preferred_car_id: string | null
          requester_id: string
          reserved_at: string | null
          return_anchor: Database["public"]["Enums"]["time_anchor"]
          return_at: string | null
          ride_description: string | null
          ride_type_id: string
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served_by_alternative: boolean
          status: Database["public"]["Enums"]["request_status"]
          status_reason: string | null
          submitted_at: string | null
          template_id: string | null
          trip_shape: Database["public"]["Enums"]["trip_shape"]
          trip_type: Database["public"]["Enums"]["trip_type"]
          updated_at: string
          version: number
          week_start: string
        }
        SetofOptions: {
          from: "*"
          to: "requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _ride_shorten_tell_requester: {
        Args: {
          ch: Database["public"]["Tables"]["ride_change_requests"]["Row"]
          p_party_name: string
          p_variant: string
        }
        Returns: undefined
      }
      _ride_stop_base: { Args: { p_ride_id: string }; Returns: string }
      _ride_stop_guard: {
        Args: { p_ride_id: string }
        Returns: {
          auto_relocation: boolean
          blocked_until: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          car_id: string
          created_at: string
          created_by: string
          created_by_solver_run_id: string | null
          department_id: string
          destination_id: string
          draft_hold: boolean
          driver_id: string | null
          ends_at: string
          flag_reason: string | null
          holds_time_only: boolean
          id: string
          is_pinned: boolean
          needs_driver: boolean
          notes: string | null
          origin_id: string
          overflow_allowed: boolean
          overnight_ack_at: string | null
          overnight_ack_by: string | null
          pin_reason: string | null
          planning_conflict: boolean
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["ride_status"]
          turnaround: string
          turnaround_override_minutes: number | null
          updated_at: string
          version: number
          week_start: string
        }
        SetofOptions: {
          from: "*"
          to: "rides"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _ride_stop_notify: {
        Args: {
          p_actor_name: string
          p_added: string
          p_after: Json
          p_before: Json
          p_joined: string[]
          p_left_out: string[]
          p_left_return: string[]
          p_pid: string
          p_removed: string
          p_ride_id: string
        }
        Returns: undefined
      }
      _ride_stop_precheck: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id: string
          p_place_text: string
          p_ride_id: string
        }
        Returns: undefined
      }
      _ride_stop_probe: {
        Args: {
          p_actor: string
          p_after: number
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id: string
          p_place_text: string
          p_ride_id: string
          p_timing: string
        }
        Returns: Json
      }
      _ride_stop_remove_do: {
        Args: {
          p_actor: string
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id: string
          p_place_text: string
          p_remove: string[]
          p_ride_id: string
        }
        Returns: Json
      }
      _ride_stretches_build: { Args: { p_ride_id: string }; Returns: Json }
      _ride_task_people: { Args: { p_ride_id: string }; Returns: string[] }
      _rider_place_ok: {
        Args: { p_department_id: string; p_id: string; p_text: string }
        Returns: boolean
      }
      _riders_canon: { Args: { p_riders: Json }; Returns: Json }
      _riders_off_route: { Args: { p_request_id: string }; Returns: Json }
      _round_up_ride_end: {
        Args: { p_end: string; p_start: string }
        Returns: string
      }
      _round5: { Args: { _at: string }; Returns: string }
      _route_add_place: {
        Args: {
          p_after: number
          p_kind: string
          p_place_id: string
          p_place_text: string
          p_request: string
          p_route: Json
        }
        Returns: Record<string, unknown>
      }
      _route_eta_retimed:
        | {
            Args: {
              p_margin: number
              p_route: Json
              p_stop: number
              p_win: Json
            }
            Returns: Json
          }
        | {
            Args: {
              p_direct: boolean
              p_margin: number
              p_route: Json
              p_stop: number
              p_win: Json
            }
            Returns: Json
          }
      _route_eta_shown: {
        Args: {
          p_department_id: string
          p_ends: string
          p_route: Json
          p_starts: string
        }
        Returns: Json
      }
      _route_eta_shown_if_middle: {
        Args: {
          p_department_id: string
          p_ends: string
          p_route: Json
          p_starts: string
        }
        Returns: Json
      }
      _route_hop_minutes: {
        Args: { p_from: string; p_to: string }
        Returns: number
      }
      _route_kept_marks: {
        Args: { p_ride_id: string; p_route: Json }
        Returns: Json
      }
      _rr_on_leg: {
        Args: {
          p_chain: string
          p_covers_out: boolean
          p_covers_return: boolean
          p_leg: string
        }
        Returns: boolean
      }
      _run_as_owner: {
        Args: { p_owner: string; p_sql: string }
        Returns: undefined
      }
      _save_request_alternative: {
        Args: { p_old_depart: string; p_payload: Json; p_request_id: string }
        Returns: undefined
      }
      _seats_fit_once: {
        Args: {
          p_adults: number
          p_bonus: number
          p_boosters: number
          p_car_id: string
          p_child_seats: number
          p_guests?: Json
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
        }
        Returns: boolean
      }
      _send_board_changes: {
        Args: {
          h: Database["public"]["Tables"]["held_notices"]["Row"]
          p_before: Json
          p_now: Json
        }
        Returns: undefined
      }
      _send_draft_proposals: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_skip: string[]
          p_week_start: string
        }
        Returns: Json
      }
      _send_held: {
        Args: { h: Database["public"]["Tables"]["held_notices"]["Row"] }
        Returns: undefined
      }
      _series_blocked_detail: {
        Args: {
          p_car_id: string
          p_from: string
          p_origin: string
          p_reason: string
          p_series_id: string
          p_to: string
        }
        Returns: string
      }
      _series_span_blocker: {
        Args: {
          p_car_id: string
          p_exclude: string[]
          p_from: string
          p_requester: string
          p_ta: string
          p_to: string
        }
        Returns: Json
      }
      _shares_child: {
        Args: { p_a: string; p_b: string; p_department: string }
        Returns: boolean
      }
      _shift_place_on_car: { Args: { p_proposal_id: string }; Returns: string }
      _short_turnaround_before_info: {
        Args: { p_car: string; p_exclude: string; p_start: string }
        Returns: Json
      }
      _short_turnaround_info: {
        Args: { p_car: string; p_end: string; p_exclude: string }
        Returns: Json
      }
      _small_trunk_check: {
        Args: { p_allow: boolean; p_car_id: string; p_request_ids: string[] }
        Returns: undefined
      }
      _small_trunk_detail: {
        Args: { p_car_id: string; p_request_ids: string[] }
        Returns: string
      }
      _small_trunk_detail_for: {
        Args: { p_car_id: string; p_request_ids: string[]; p_ride_id: string }
        Returns: string
      }
      _small_trunk_mode: { Args: { p_allow: boolean }; Returns: undefined }
      _small_trunk_probe: { Args: { p_request_id: string }; Returns: string }
      _stop_schedule: {
        Args: {
          p_allow_shrink?: boolean
          p_default_start: number
          p_margin?: number
          p_points: Json
          p_stop_minutes: number
          p_win?: Json
        }
        Returns: Json
      }
      _stretch_loads: {
        Args: { p_points: number; p_riders: Json }
        Returns: Json
      }
      _sync_car_owner_id: { Args: { p_car: string }; Returns: undefined }
      _sync_draft_hold: { Args: { p_request_id: string }; Returns: undefined }
      _tell_riders_request_ended: {
        Args: { p_by: string; p_only?: string; p_request_ids: string[] }
        Returns: undefined
      }
      _time_change_line: {
        Args: {
          _day_level?: boolean
          _new_end: string
          _new_start: string
          _old_end: string
          _old_start: string
        }
        Returns: string
      }
      _undo_board_txid: {
        Args: { p_department_id: string; p_txid: number }
        Returns: undefined
      }
      _undo_row_department: {
        Args: { p_row: Json; p_table: string }
        Returns: string
      }
      _undo_row_where: { Args: { p_table: string }; Returns: string }
      _undo_tables: { Args: never; Returns: string[] }
      _unmerge_core: {
        Args: { p_reason: string; p_request_id: string; p_ride_id: string }
        Returns: undefined
      }
      _unpublished_days_label: {
        Args: { p_department_id: string; p_now?: string; p_week_start: string }
        Returns: string
      }
      _validate_alternative_payload: {
        Args: { p_payload: Json; p_request_id: string }
        Returns: Json
      }
      _wcs_note: {
        Args: {
          p_department_id: string
          p_kind: string
          p_public: boolean
          p_week_start: string
        }
        Returns: undefined
      }
      _window_text: { Args: { _dep: string; _ret: string }; Returns: string }
      ack_ask_disclaimer: { Args: never; Returns: undefined }
      add_car_owner: {
        Args: { p_car_id: string; p_profile_id: string }
        Returns: undefined
      }
      add_ride_passengers: {
        Args: {
          p_allow_busy?: boolean
          p_expected_version: number
          p_passengers: Json
          p_ride_id: string
        }
        Returns: undefined
      }
      add_ride_stop: {
        Args: {
          p_accept?: string[]
          p_after: number
          p_allow_busy?: boolean
          p_expected_version: number
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_passengers?: Json
          p_place_id?: string
          p_place_text?: string
          p_ride_id: string
          p_timing?: string
        }
        Returns: Json
      }
      admin_approve_member: {
        Args: { p_department_id: string; p_profile_id: string }
        Returns: undefined
      }
      admin_set_ask_access: {
        Args: { p_enabled: boolean; p_profile_id: string }
        Returns: undefined
      }
      admin_set_car_admin: {
        Args: {
          p_department_id: string
          p_is_car_admin: boolean
          p_profile_id: string
        }
        Returns: undefined
      }
      admin_set_sadran_assignments: {
        Args: {
          p_department_id: string
          p_profile_ids: string[]
          p_week_start?: string
        }
        Returns: undefined
      }
      admin_update_member: {
        Args: { p_details: Json; p_profile_id: string }
        Returns: undefined
      }
      advance_week_phases: { Args: { p_now?: string }; Returns: number }
      agree_proposal_offline: { Args: { p_proposal_id: string }; Returns: Json }
      agree_proposals_offline: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      alternative_served_weight: {
        Args: { p_department_id: string }
        Returns: number
      }
      answer_proposal: {
        Args: {
          p_accept: boolean
          p_note?: string
          p_token: string
          p_via?: Database["public"]["Enums"]["answer_channel"]
        }
        Returns: Json
      }
      answer_short_turnaround: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: Json
      }
      apply_proposal: { Args: { p_proposal_id: string }; Returns: string }
      apply_solver_result: {
        Args: { p_department_id: string; p_payload: Json; p_week_start: string }
        Returns: Json
      }
      approve_claim: {
        Args: { p_offer_id: string; p_request_id: string }
        Returns: string
      }
      ask_begin_turn: {
        Args: {
          p_conversation_id?: string
          p_department_id: string
          p_profile_id: string
        }
        Returns: Json
      }
      ask_context: {
        Args: { p_department_id: string; p_now?: string }
        Returns: Json
      }
      ask_fix_log: {
        Args: {
          p_department_id: string
          p_error?: string
          p_flags?: string[]
          p_latency_ms?: number
          p_model?: string
          p_problem: string
          p_prompt_version?: string
          p_raw_answer: Json
          p_source: string
          p_tool_calls?: Json
          p_week_start: string
        }
        Returns: string
      }
      ask_fix_outcome: {
        Args: {
          p_picked?: number
          p_plan_id?: string
          p_run_id: string
          p_shown?: number
        }
        Returns: undefined
      }
      ask_plan_context: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      ask_plan_run: {
        Args: {
          p_accept?: string[]
          p_agreed?: string[]
          p_apply: boolean
          p_department_id: string
          p_fingerprint?: string
          p_idea?: string
          p_source?: string
          p_steps: Json
          p_summary?: Json
          p_text?: string
          p_week_start: string
        }
        Returns: Json
      }
      ask_plan_undo: {
        Args: { p_plan_id: string; p_redo?: boolean }
        Returns: Json
      }
      ask_record_turn: {
        Args: { p_conversation_id: string; p_position: number; p_turn: Json }
        Returns: string
      }
      assert_car_chain: {
        Args: { _car: string; _week: string }
        Returns: undefined
      }
      assert_duration_lock: {
        Args: {
          p_dep_early: string
          p_dep_late: string
          p_depart: string
          p_depart_anchor: Database["public"]["Enums"]["time_anchor"]
          p_ret_early: string
          p_ret_late: string
          p_return: string
          p_return_anchor: Database["public"]["Enums"]["time_anchor"]
          p_series_id: string
          p_trip_type: Database["public"]["Enums"]["trip_type"]
        }
        Returns: undefined
      }
      assert_named_passenger_counts: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      assert_not_direct_rpc: {
        Args: { p_function: string }
        Returns: undefined
      }
      assert_private_car_owner_only: {
        Args: { p_actor: string; p_car: string; p_requester: string }
        Returns: undefined
      }
      assert_private_car_request: {
        Args: { p_actor: string; p_car: string; p_request: string }
        Returns: undefined
      }
      assert_publication_scores: {
        Args: { p_department_id: string; p_scores: Json; p_week_start: string }
        Returns: undefined
      }
      assert_ride_driver: { Args: { p_ride_id: string }; Returns: undefined }
      assert_ride_request_day: {
        Args: { p_ride_id: string }
        Returns: undefined
      }
      assert_ride_seats_fit: { Args: { v_ride: string }; Returns: undefined }
      assert_same_day_window: {
        Args: { p_end: string; p_start: string }
        Returns: undefined
      }
      award_freed_option: {
        Args: { p_offer_id: string; p_request_ids: string[] }
        Returns: Json
      }
      board_changes_since: {
        Args: {
          p_after?: number
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      board_live_events: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      board_rides_by_ids: {
        Args: { p_ride_ids: string[] }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      board_rows: {
        Args: { p_ride_ids: string[] }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      can_define_car_checklist: {
        Args: { p_department_id: string }
        Returns: boolean
      }
      can_edit_request: { Args: { p_request: string }; Returns: boolean }
      can_manage_any_open_week: {
        Args: { p_department_id: string }
        Returns: boolean
      }
      can_manage_car: { Args: { p_car_id: string }; Returns: boolean }
      can_manage_operations: {
        Args: { p_department_id?: string }
        Returns: boolean
      }
      can_manage_week: {
        Args: { _dept: string; _week: string }
        Returns: boolean
      }
      cancel_reservation: { Args: { p_id: string }; Returns: undefined }
      cancel_ride: {
        Args: {
          p_expected_version?: number
          p_reason: string
          p_ride_id: string
        }
        Returns: undefined
      }
      cancel_ride_before_series: {
        Args: {
          p_expected_version?: number
          p_reason: string
          p_ride_id: string
        }
        Returns: undefined
      }
      cancel_ride_change: { Args: { p_change_id: string }; Returns: undefined }
      cancel_ride_change_before_planning: {
        Args: { p_change_id: string }
        Returns: undefined
      }
      cancel_ride_part: {
        Args: {
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      cancel_ride_without_passengers: {
        Args: {
          p_expected_version?: number
          p_reason: string
          p_ride_id: string
        }
        Returns: undefined
      }
      cancel_series_day: {
        Args: {
          p_as_sadran?: boolean
          p_close?: boolean
          p_expected_version: number
          p_reason?: string
          p_ride_id: string
        }
        Returns: undefined
      }
      cancel_waitlist_group: {
        Args: { p_expected_version: number; p_group_id: string }
        Returns: Json
      }
      car_active_fuel: {
        Args: { _car_id: string }
        Returns: Database["public"]["Enums"]["car_fuel_type"]
      }
      car_base_location: { Args: { _car: string }; Returns: string }
      car_care_recipients: { Args: { _car_id: string }; Returns: string[] }
      car_fits: {
        Args: {
          _adults: number
          _boosters: number
          _car: string
          _child_seats: number
        }
        Returns: boolean
      }
      car_has_owners: { Args: { p_car: string }; Returns: boolean }
      car_held_by_waitlist_group: {
        Args: {
          p_car_id: string
          p_from: string
          p_request_id: string
          p_until: string
        }
        Returns: boolean
      }
      car_location_at: { Args: { _at: string; _car: string }; Returns: string }
      car_location_excluding: {
        Args: { _at: string; _car: string; _exclude: string }
        Returns: string
      }
      car_meets_needs: {
        Args: { _car: string; _luggage: number; _tow: number }
        Returns: boolean
      }
      car_mileage_totals: {
        Args: {
          p_department_id: string
          p_week_start: string
          p_weeks?: number
        }
        Returns: {
          car_id: string
          km: number
          source: string
        }[]
      }
      car_next_ride_id: {
        Args: { _after: string; _car: string }
        Returns: string
      }
      car_next_ride_origin: {
        Args: { _after: string; _car: string }
        Returns: string
      }
      car_replaced_days: {
        Args: { p_car_ids: string[]; p_from: string; p_to: string }
        Returns: {
          car_id: string
          day: string
          plate: string
        }[]
      }
      car_start_locations: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          base_location_id: string
          car_id: string
          location_id: string
        }[]
      }
      car_takes_luggage: {
        Args: { _car: string; _count: number }
        Returns: boolean
      }
      car_wait_needed_elsewhere: {
        Args: {
          p_dept: string
          p_exclude: string[]
          p_from: string
          p_to: string
          p_week: string
        }
        Returns: boolean
      }
      car_week_end_ok: {
        Args: { _after: string; _car: string; _end_place: string }
        Returns: boolean
      }
      chauffeur_ride_minutes: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
        }
        Returns: number
      }
      child_request_overlaps: {
        Args: {
          p_child_names: string[]
          p_depart_at: string
          p_department_id: string
          p_exclude_request_id?: string
          p_return_at: string
        }
        Returns: {
          child_name: string
          depart_at: string
          request_id: string
          requester_name: string
          return_at: string
        }[]
      }
      claim_freed_slot: {
        Args: { p_offer_id: string; p_request_id: string }
        Returns: undefined
      }
      claim_ride_driver: {
        Args: {
          p_allow_busy?: boolean
          p_expected_version: number
          p_ride_id: string
        }
        Returns: undefined
      }
      close_offer: { Args: { p_offer_id: string }; Returns: undefined }
      close_request: {
        Args: {
          p_expected_version: number
          p_reason?: string
          p_request_id: string
        }
        Returns: Json
      }
      close_week_requests: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: undefined
      }
      closed_request_closers: {
        Args: { p_ids: string[] }
        Returns: {
          closed_at: string
          closed_by: string
          closed_by_name: string
          request_id: string
        }[]
      }
      complete_car_task: { Args: { p_task_id: string }; Returns: undefined }
      compute_week_stats: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: undefined
      }
      connect_drop_off_legs: {
        Args: { _car: string; _week: string }
        Returns: undefined
      }
      create_car_maintenance: {
        Args: {
          p_car_id: string
          p_ends_at: string
          p_reason?: string
          p_starts_at: string
        }
        Returns: string
      }
      create_department: {
        Args: {
          p_name: string
          p_slug: string
          p_source_department_id?: string
        }
        Returns: {
          created_at: string
          home_destination_id: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "departments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_policy_version: {
        Args: {
          p_note?: string
          p_policy_id: string
          p_rules: Json
          p_settings?: Json
        }
        Returns: string
      }
      create_proposal: {
        Args: {
          p_created_via?: string
          p_party_profile_ids?: string[]
          p_payload: Json
          p_reason_he: string
          p_request_id: string
          p_ride_id: string
          p_type: Database["public"]["Enums"]["proposal_type"]
        }
        Returns: string
      }
      create_waitlist_group: {
        Args: {
          _day: string
          _department_id: string
          _request_ids: string[]
          _week_start: string
        }
        Returns: string
      }
      crypt: { Args: { password: string; salt: string }; Returns: string }
      current_week_start: { Args: never; Returns: string }
      day_date_label:
        | { Args: { _at: string }; Returns: string }
        | { Args: { _d: string }; Returns: string }
      delete_car_checklist_item: {
        Args: { p_item_id: string }
        Returns: undefined
      }
      delete_car_guide: { Args: { p_guide_id: string }; Returns: undefined }
      delete_car_guide_topic: {
        Args: { p_topic_id: string }
        Returns: undefined
      }
      delete_car_maintenance: {
        Args: { p_block_id: string }
        Returns: undefined
      }
      deliver_changelog: {
        Args: { p_body: string; p_entry_id: string; p_title: string }
        Returns: boolean
      }
      department_stats: {
        Args: { p_department_id: string; p_from: string; p_to: string }
        Returns: Json
      }
      digest:
        | { Args: { data: string; type: string }; Returns: string }
        | { Args: { data: string; type: string }; Returns: string }
      discard_proposal: { Args: { p_proposal_id: string }; Returns: undefined }
      discuss_freed_candidates: {
        Args: { p_offer_id: string; p_request_ids: string[] }
        Returns: string
      }
      dispatch_push_outbox_row: { Args: { _id: number }; Returns: undefined }
      dissolve_unservable_waitlist_groups: {
        Args: { p_day: string; p_department_id: string; p_week_start: string }
        Returns: number
      }
      drain_push_outbox: { Args: { _now?: string }; Returns: number }
      edit_ride: {
        Args: { p_expected_version?: number; p_ride: Json }
        Returns: string
      }
      edit_ride_before_planning: {
        Args: { p_expected_version?: number; p_ride: Json }
        Returns: string
      }
      edit_ride_before_series: {
        Args: { p_expected_version?: number; p_ride: Json }
        Returns: string
      }
      edit_ride_over_reservation: {
        Args: {
          p_expected_version: number
          p_reservation_id: string
          p_reservation_version: number
          p_ride: Json
          p_trimmed?: Json
        }
        Returns: string
      }
      eligible_leg_driver: { Args: { p_request_id: string }; Returns: string }
      enqueue_notification: {
        Args: {
          _data?: Json
          _dedupe_key?: string
          _department_id: string
          _event: Database["public"]["Enums"]["notification_event"]
          _recipient: string
          _vars?: Json
          _week_start: string
        }
        Returns: string
      }
      ensure_department_weeks: {
        Args: { p_department_id: string }
        Returns: undefined
      }
      ensure_upcoming_week: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: undefined
      }
      enter_waiting_list: { Args: { p_payload: Json }; Returns: Json }
      expire_freed_offers: { Args: { _now?: string }; Returns: number }
      expire_proposals: { Args: { _now?: string }; Returns: number }
      extend_chauffeur_pickup_drive: {
        Args: { _car: string; _week: string }
        Returns: undefined
      }
      fail_freed_offer: {
        Args: { p_offer_id: string; p_reason: string }
        Returns: undefined
      }
      fairness_stats: {
        Args: {
          p_department_id: string
          p_lookback_weeks: number
          p_week_start: string
        }
        Returns: {
          granted_hours: number
          profile_id: string
        }[]
      }
      finish_ask_conversation: {
        Args: {
          p_conversation_id: string
          p_diff?: Json
          p_outcome: string
          p_request_id?: string
          p_sent?: Json
        }
        Returns: undefined
      }
      flag_car_chain_breaks: {
        Args: { p_car: string; p_week: string }
        Returns: number
      }
      flush_held_notices: {
        Args: {
          p_days?: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: number
      }
      flush_sadran_digests: { Args: { p_now?: string }; Returns: undefined }
      form_waitlist_groups: {
        Args: { p_day: string; p_department_id: string; p_week_start: string }
        Returns: number
      }
      freed_candidate_placeable: {
        Args: { p_offer_id: string; p_request_id: string }
        Returns: boolean
      }
      freed_car_preview: {
        Args: { p_action: string; p_args: Json }
        Returns: Json
      }
      freed_offer_group: { Args: { _offer: string }; Returns: string }
      freed_slot_candidates: {
        Args: { _offer: string }
        Returns: {
          fits: boolean
          request_id: string
          requester_id: string
          slack: string
        }[]
      }
      freed_slot_priority_requests: {
        Args: { _offer: string }
        Returns: string[]
      }
      freed_slot_rank_input: { Args: { p_offer_id: string }; Returns: Json }
      gen_random_bytes: { Args: { count: number }; Returns: string }
      gen_salt: { Args: { type: string }; Returns: string }
      generate_token: { Args: never; Returns: string }
      grant_admin: { Args: { p_profile_id: string }; Returns: undefined }
      hand_over_own_ride: {
        Args: {
          p_expected_version: number
          p_new_driver: string
          p_ride_id: string
        }
        Returns: Json
      }
      haversine_km: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      housekeeping: { Args: { p_now?: string }; Returns: undefined }
      initialize_department_catalogs: {
        Args: { p_department_id: string; p_source_department_id: string }
        Returns: undefined
      }
      invoke_on_ride_cancelled: { Args: { _offer: string }; Returns: undefined }
      is_admin: { Args: never; Returns: boolean }
      is_approved: { Args: never; Returns: boolean }
      is_car_admin: { Args: { _dept: string }; Returns: boolean }
      is_car_owner: {
        Args: { p_car: string; p_person: string }
        Returns: boolean
      }
      is_car_responsible: { Args: { _car_id: string }; Returns: boolean }
      is_day_public: {
        Args: { p_day: string; p_department_id: string; p_week_start: string }
        Returns: boolean
      }
      is_guardian_on_request: { Args: { p_request: string }; Returns: boolean }
      is_proposal_party: { Args: { _proposal_id: string }; Returns: boolean }
      is_quarter_hour: { Args: { _t: string }; Returns: boolean }
      is_request_companion: { Args: { _request_id: string }; Returns: boolean }
      is_ride_editor_of: {
        Args: { p_department: string; p_owner: string }
        Returns: boolean
      }
      is_sadran: { Args: { _dept: string; _week: string }; Returns: boolean }
      is_sadran_any: { Args: { _dept: string }; Returns: boolean }
      is_same_day_end: { Args: { p_end: string }; Returns: boolean }
      is_week_public: {
        Args: { _dept: string; _week: string }
        Returns: boolean
      }
      join_drop_off_legs: {
        Args: {
          p_allow_small_trunk?: boolean
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: string
      }
      join_other_ride: {
        Args: {
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: undefined
      }
      join_ride_with_request: {
        Args: {
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: undefined
      }
      join_waitlist_discussion: {
        Args: { p_request_id: string }
        Returns: Json
      }
      join_waitlist_group: { Args: { p_request_id: string }; Returns: string }
      joinable_rides_for_request: {
        Args: { p_request_id: string }
        Returns: {
          car_name: string
          car_type: Database["public"]["Enums"]["car_type"]
          destination_name: string
          distance_km: number
          driver_name: string
          driver_phone: string
          ends_at: string
          free_seats: number
          ride_id: string
          starts_at: string
        }[]
      }
      leave_merged_ride: {
        Args: {
          p_expected_version: number
          p_new_driver?: string
          p_ride_id: string
        }
        Returns: Json
      }
      leave_merged_ride_fit:
        | {
            Args: { p_expected_version: number; p_ride_id: string }
            Returns: Json
          }
        | {
            Args: {
              p_expected_version: number
              p_new_driver: string
              p_ride_id: string
            }
            Returns: Json
          }
      leave_ride_as_guest: {
        Args: {
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      leave_ride_fit_preview:
        | {
            Args: { p_expected_version: number; p_ride_id: string }
            Returns: Json
          }
        | {
            Args: {
              p_expected_version: number
              p_new_driver: string
              p_ride_id: string
            }
            Returns: Json
          }
      log_car_care: {
        Args: {
          _car_id: string
          _kind: Database["public"]["Enums"]["car_care_kind"]
          _note?: string
          _tires?: Json
        }
        Returns: string
      }
      log_car_kilometrage: {
        Args: { p_car_id: string; p_km: number }
        Returns: string
      }
      mark_ask_turn: {
        Args: { p_thumbs_down: boolean; p_turn_id: string }
        Returns: undefined
      }
      mark_board_seen: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: number
      }
      mark_car_move: {
        Args: {
          p_at: string
          p_car_id: string
          p_from_place: string
          p_minutes: number
          p_people?: string[]
          p_to_place: string
        }
        Returns: string
      }
      match_department_place: {
        Args: { p_department_id: string; p_text: string }
        Returns: string
      }
      materialize_department_weeks: {
        Args: { p_department_id: string; p_now: string }
        Returns: number
      }
      materialize_templates: { Args: never; Returns: number }
      may_use_private_car: {
        Args: { p_car: string; p_person: string; p_week?: string }
        Returns: boolean
      }
      maybe_apply_accepted_proposal: {
        Args: { p_proposal_id: string }
        Returns: undefined
      }
      member_merge_preview: {
        Args: {
          p_request_id: string
          p_ride_id: string
          p_source_ride_id: string
        }
        Returns: Json
      }
      member_merge_ride: {
        Args: {
          p_agreed?: boolean
          p_allow_long_detour?: boolean
          p_allow_small_trunk?: boolean
          p_chain_via?: boolean
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
          p_source_ride_id: string
          p_wait?: boolean
        }
        Returns: Json
      }
      member_of: { Args: { _dept: string }; Returns: boolean }
      merge_destination: {
        Args: { p_source_id: string; p_target_id: string }
        Returns: undefined
      }
      merge_preview: {
        Args: {
          p_leg?: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      merge_previews: { Args: { p_specs: Json }; Returns: Json }
      merge_request_fingerprint: {
        Args: { p_request_id: string }
        Returns: string
      }
      merge_short_drop_off_rides: {
        Args: { _car: string; _week: string }
        Returns: undefined
      }
      move_car_checklist_item: {
        Args: { p_direction: number; p_item_id: string }
        Returns: undefined
      }
      move_car_guide_topic: {
        Args: { p_direction: number; p_topic_id: string }
        Returns: undefined
      }
      move_series: {
        Args: {
          p_expected_version?: number
          p_new_car_id: string
          p_series_id: string
        }
        Returns: Json
      }
      my_car_tasks: {
        Args: never
        Returns: {
          car_id: string
          car_name: string
          department_id: string
          kind: Database["public"]["Enums"]["car_task_kind"]
          note: string
          requested_at: string
          requested_by: string
          requested_by_name: string
          ride_ends_at: string
          ride_id: string
          ride_starts_at: string
          task_id: string
          window_ends_at: string
          window_starts_at: string
        }[]
      }
      my_co_guardians: {
        Args: { p_department_id: string }
        Returns: {
          child_id: string
          display_name: string
          profile_id: string
        }[]
      }
      my_companion_request_ids: { Args: never; Returns: string[] }
      my_department_access: { Args: { p_department_id: string }; Returns: Json }
      my_department_ids: { Args: never; Returns: string[] }
      my_guarded_request_ids: { Args: never; Returns: string[] }
      my_owned_car_ids: { Args: never; Returns: string[] }
      my_proposal_ids: { Args: never; Returns: string[] }
      my_ride_editor_links: {
        Args: never
        Returns: {
          co_parent: boolean
          department_id: string
          direction: string
          named: boolean
          person_id: string
          person_name: string
        }[]
      }
      my_ride_owners: {
        Args: never
        Returns: {
          department_id: string
          owner_id: string
        }[]
      }
      my_ride_parts: {
        Args: { p_ride_ids: string[] }
        Returns: {
          ends_at: string
          ride_id: string
          starts_at: string
          whole: boolean
        }[]
      }
      my_sadran_department_ids: { Args: never; Returns: string[] }
      my_sadran_weeks: {
        Args: never
        Returns: {
          department_id: string
          week_start: string
        }[]
      }
      my_upcoming_rides: {
        Args: { p_department_id?: string; p_now?: string }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      normalize_place_text: { Args: { p_text: string }; Returns: string }
      notification_context: {
        Args: {
          _data: Json
          _department_id: string
          _recipient: string
          _week_start: string
        }
        Returns: Json
      }
      notification_context_extra: { Args: { _data: Json }; Returns: Json }
      notification_default_url: {
        Args: {
          _data: Json
          _department_id: string
          _event: Database["public"]["Enums"]["notification_event"]
          _recipient?: string
          _week_start: string
        }
        Returns: string
      }
      notify_unpublished_after_close: {
        Args: { p_now?: string }
        Returns: number
      }
      notify_waitlist_contested: {
        Args: { _group_id: string; _new_profile?: string; _variant?: string }
        Returns: undefined
      }
      one_way_partner: {
        Args: { p_car_id: string; p_out_dep?: string; p_request_id: string }
        Returns: Json
      }
      open_week: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string
      }
      overlap_confirmed: { Args: never; Returns: boolean }
      pair_one_way_legs: {
        Args: { p_dept: string; p_week: string }
        Returns: undefined
      }
      person_ride_span: {
        Args: { p_profile_id: string; p_ride_id: string }
        Returns: unknown
      }
      phone_of: { Args: { _profile: string }; Returns: string }
      place_freed_slot_request: {
        Args: {
          p_actor: string
          p_offer_id: string
          p_reason: string
          p_request_id: string
        }
        Returns: string
      }
      place_on_own_car: {
        Args: {
          p_allow_small_trunk?: boolean
          p_car_id: string
          p_request_id: string
        }
        Returns: Json
      }
      place_one_way_pair: {
        Args: {
          p_car: string
          p_out: string
          p_out_dep?: string
          p_return: string
        }
        Returns: Json
      }
      place_request_on_any_free_car: {
        Args: {
          p_actor: string
          p_dep: string
          p_reason: string
          p_request_id: string
          p_ret: string
        }
        Returns: string
      }
      place_request_on_any_free_car_as_system: {
        Args: { p_actor: string; p_request_id: string }
        Returns: string
      }
      place_request_on_car: {
        Args: {
          p_actor: string
          p_car_id: string
          p_dep: string
          p_manual: boolean
          p_named_driver: string
          p_reason?: string
          p_request_id: string
          p_ret: string
        }
        Returns: string
      }
      place_series: {
        Args: {
          p_car_id: string
          p_pin?: boolean
          p_pin_reason?: string
          p_series_id: string
        }
        Returns: Json
      }
      place_series_on_car: {
        Args: {
          p_allow_small_trunk?: boolean
          p_car_id: string
          p_series_id: string
        }
        Returns: Json
      }
      place_travel: {
        Args: { p_from: string; p_to: string }
        Returns: {
          distance_km: number
          source: string
          travel_minutes: number
        }[]
      }
      place_travel_for_week: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          destination_id: string
          distance_km: number
          origin_id: string
          source: string
          travel_minutes: number
        }[]
      }
      place_waiting_request: {
        Args: {
          p_accept?: string[]
          p_car_id: string
          p_depart_at: string
          p_expected_version: number
          p_request_id: string
          p_return_at: string
        }
        Returns: Json
      }
      planning_month: {
        Args: { p_department_id: string; p_from: string; p_to: string }
        Returns: Json
      }
      policy_week_alignment: { Args: { p_policy_id: string }; Returns: Json }
      preference_stats: { Args: never; Returns: Json }
      prepare_manual_ride_window: {
        Args: {
          p_car_id: string
          p_ends_at: string
          p_ride_id?: string
          p_starts_at: string
          p_week_start: string
        }
        Returns: number
      }
      prepare_manual_ride_window_before_planning: {
        Args: {
          p_car_id: string
          p_ends_at: string
          p_ride_id?: string
          p_starts_at: string
          p_week_start: string
        }
        Returns: number
      }
      preview_day_car_swap: {
        Args: {
          p_car_a: string
          p_car_b: string
          p_day: string
          p_department_id: string
          p_from?: string
          p_until?: string
          p_week_start: string
        }
        Returns: Json
      }
      preview_send_all: {
        Args: {
          p_days?: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      private_car_users: {
        Args: { p_department: string; p_week?: string }
        Returns: {
          car_id: string
          person_id: string
        }[]
      }
      profile_phones: {
        Args: { p_ids: string[] }
        Returns: {
          id: string
          phone: string
        }[]
      }
      proposal_car_conflicts: { Args: { p_proposal_id: string }; Returns: Json }
      proposal_party_texts: {
        Args: { p_proposal_id: string }
        Returns: {
          body: string
          profile_id: string
          variant: string
        }[]
      }
      proposal_reader_vars: {
        Args: { p_profile_id: string; p_proposal_id: string }
        Returns: Json
      }
      proposal_system_withdraw: {
        Args: { p_proposal_id: string; p_reason?: string; p_variant: string }
        Returns: undefined
      }
      proposal_viewer_merge: {
        Args: { p_profile_id: string; p_proposal_id: string }
        Returns: Json
      }
      publication_conflict_details: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: {
          other_ride_id: string
          reason: string
          ride_id: string
        }[]
      }
      publication_conflicting_ride_ids: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: string[]
      }
      publication_conflicts: {
        Args: {
          p_days?: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      publication_readiness: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: Json
      }
      publish_scores_fingerprint: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string
      }
      publish_siddur: {
        Args: {
          p_allow_driverless?: boolean
          p_allow_unanswered?: boolean
          p_days?: string[]
          p_department_id: string
          p_expected_fingerprint?: string
          p_policy_scores?: Json
          p_profile_scores?: Json
          p_week_start: string
        }
        Returns: string
      }
      raise_stale_version: { Args: never; Returns: undefined }
      realtime_topic_authorized: { Args: { p_topic: string }; Returns: boolean }
      record_answer_on_behalf: {
        Args: {
          p_accept: boolean
          p_note?: string
          p_profile_id: string
          p_proposal_id: string
        }
        Returns: undefined
      }
      record_solver_preview: {
        Args: { p_department_id: string; p_payload: Json; p_week_start: string }
        Returns: string
      }
      refresh_car_turnarounds: {
        Args: { p_car_id: string; p_week_start: string }
        Returns: undefined
      }
      refresh_freed_offer: { Args: { p_offer_id: string }; Returns: undefined }
      refresh_ride_flags: { Args: { p_car: string }; Returns: number }
      refresh_week_travel: { Args: { p_now?: string }; Returns: number }
      register_push_subscription: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: string
      }
      release_request_booking: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      release_request_draft_rides: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      release_ride_driver: {
        Args: { p_expected_version: number; p_ride_id: string }
        Returns: undefined
      }
      remind_unsent_board_changes: {
        Args: { p_now?: string }
        Returns: undefined
      }
      remove_car_owner: {
        Args: { p_car_id: string; p_profile_id: string }
        Returns: undefined
      }
      remove_ride_person: {
        Args: { p_expected_version: number; p_key: string; p_ride_id: string }
        Returns: undefined
      }
      remove_ride_person_told: {
        Args: { p_expected_version: number; p_key: string; p_ride_id: string }
        Returns: Json
      }
      remove_ride_requester: {
        Args: {
          p_expected_version: number
          p_mode: string
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      remove_ride_requester_told: {
        Args: {
          p_expected_version: number
          p_mode: string
          p_request_id: string
          p_ride_id: string
        }
        Returns: Json
      }
      remove_ride_stop: {
        Args: {
          p_expected_version: number
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id?: string
          p_place_text?: string
          p_remove?: string[]
          p_ride_id: string
        }
        Returns: Json
      }
      render_notification_text: {
        Args: { _text: string; _vars: Json }
        Returns: string
      }
      reopen_week: {
        Args: {
          p_department_id: string
          p_expected_fingerprint: string
          p_phase: Database["public"]["Enums"]["week_phase"]
          p_week_start: string
        }
        Returns: undefined
      }
      replace_request_riders: {
        Args: { p_department_id: string; p_request_id: string; p_riders: Json }
        Returns: undefined
      }
      replace_request_stops: {
        Args: {
          p_department_id: string
          p_has_return: boolean
          p_request_id: string
          p_stops: Json
        }
        Returns: undefined
      }
      report_car_issue: {
        Args: {
          _car_id: string
          _category: Database["public"]["Enums"]["car_issue_category"]
          _description: string
          _photo_path?: string
        }
        Returns: string
      }
      report_car_issue_unsafe_maintenance: {
        Args: { p_ends_at: string; p_issue_id: string }
        Returns: string
      }
      report_car_issue_unsafe_to_maintenance: {
        Args: { p_hours?: number; p_issue_id: string }
        Returns: string
      }
      report_client_preferences: {
        Args: { p_app_version?: string; p_device_id: string; p_prefs: Json }
        Returns: undefined
      }
      request_awaits_driver: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      request_booking_info: { Args: { p_request_id: string }; Returns: Json }
      request_car_tasks: {
        Args: {
          p_car_id: string
          p_kinds: Database["public"]["Enums"]["car_task_kind"][]
          p_note?: string
        }
        Returns: number
      }
      request_covered_legs: {
        Args: { p_request_id: string }
        Returns: string[]
      }
      request_has_free_car_at_origin: {
        Args: { p_request_id: string; p_strict: boolean }
        Returns: boolean
      }
      request_has_own_rides_only: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      request_history: { Args: { p_request: string }; Returns: Json }
      request_leg_route_km: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
        }
        Returns: number
      }
      request_leg_route_minutes: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
        }
        Returns: number
      }
      request_leg_route_points: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_request_id: string
        }
        Returns: {
          place_id: string
          place_text: string
          position: number
        }[]
      }
      request_legs_covered: { Args: { p_request_id: string }; Returns: boolean }
      request_legs_placed: { Args: { p_request_id: string }; Returns: boolean }
      request_needs_large_trunk: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      request_needs_tow_hitch: {
        Args: { p_request_id: string }
        Returns: boolean
      }
      request_notes: {
        Args: { p_request_ids: string[] }
        Returns: {
          notes: string
          request_id: string
        }[]
      }
      request_related: {
        Args: { p_actor: string; p_request: string }
        Returns: boolean
      }
      request_ride_change: {
        Args: {
          p_allow_small_trunk?: boolean
          p_car_id: string
          p_ends_at: string
          p_expected_version: number
          p_ride_id: string
          p_starts_at: string
        }
        Returns: string
      }
      request_ride_shorten: {
        Args: {
          p_allow_small_trunk?: boolean
          p_car_id: string
          p_cuts: Json
          p_ends_at: string
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
          p_starts_at: string
          p_talked: boolean
        }
        Returns: string
      }
      request_route_label: { Args: { p_request_id: string }; Returns: string }
      request_schedule: { Args: { p_request_id: string }; Returns: Json }
      request_served_by_public_ride: {
        Args: { _request_id: string }
        Returns: boolean
      }
      request_skipped_stops: {
        Args: { p_request_ids: string[] }
        Returns: {
          places: string[]
          request_id: string
          ride_id: string
        }[]
      }
      request_span: {
        Args: { _depart: string; _return: string }
        Returns: unknown
      }
      request_stop_etas: {
        Args: { p_request_id: string }
        Returns: {
          eta: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string
          place_text: string
          position: number
        }[]
      }
      request_stops_with_eta: {
        Args: { p_request_id: string }
        Returns: {
          active: boolean
          eta: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string
          place_text: string
          position: number
        }[]
      }
      request_waitlist_causes: {
        Args: { p_request_ids: string[] }
        Returns: {
          cause: string
          request_id: string
        }[]
      }
      required_turnaround_minutes: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: number
      }
      reservation_into_ride: {
        Args: {
          p_allow_busy?: boolean
          p_reservation_id: string
          p_reservation_version: number
          p_ride_id: string
          p_ride_version: number
        }
        Returns: undefined
      }
      reserve_live_one_way_slot: {
        Args: { p_request_id: string }
        Returns: Json
      }
      resolve_freed_offer: {
        Args: {
          p_offer_id: string
          p_options?: Json
          p_ranked_candidates: Json
        }
        Returns: undefined
      }
      resolve_waitlist_group: {
        Args: {
          p_expected_version: number
          p_group_id: string
          p_request_ids: string[]
        }
        Returns: Json
      }
      respond_ride_change: {
        Args: { p_accept: boolean; p_change_id: string }
        Returns: undefined
      }
      respond_ride_change_before_planning: {
        Args: { p_accept: boolean; p_change_id: string }
        Returns: undefined
      }
      restore_closed_request: {
        Args: { p_expected_version: number; p_request_id: string }
        Returns: Json
      }
      restore_duplicate_request: {
        Args: { p_request_id: string }
        Returns: Json
      }
      restore_removed_reservation: {
        Args: { p_ride_id: string }
        Returns: number
      }
      resume_request_template: {
        Args: { p_template_id: string }
        Returns: undefined
      }
      ride_add_matching_requests: {
        Args: { p_person_ids: string[]; p_ride_id: string }
        Returns: Json
      }
      ride_busy_people: { Args: { p_ride_id: string }; Returns: string[] }
      ride_driver_choices: { Args: { p_ride_id: string }; Returns: Json }
      ride_editor_cancel_ride: {
        Args: {
          p_expected_version?: number
          p_reason: string
          p_ride_id: string
        }
        Returns: undefined
      }
      ride_editor_withdraw_request: {
        Args: { p_expected_version: number; p_request_id: string }
        Returns: undefined
      }
      ride_is_reservation: { Args: { p_ride_id: string }; Returns: boolean }
      ride_merge_fingerprint: { Args: { p_ride_id: string }; Returns: string }
      ride_notice_destination: { Args: { p_ride_id: string }; Returns: string }
      ride_notice_request: { Args: { p_ride_id: string }; Returns: string }
      ride_notice_route: { Args: { p_ride_id: string }; Returns: string }
      ride_off_route_marks: {
        Args: { p_ride_id: string }
        Returns: {
          leg: Database["public"]["Enums"]["ride_leg"]
          person_key: string
          place: string
        }[]
      }
      ride_related: {
        Args: { p_actor: string; p_ride: string }
        Returns: boolean
      }
      ride_request_ride_leg: {
        Args: { p_request_id: string; p_ride_id: string }
        Returns: Database["public"]["Enums"]["ride_leg"]
      }
      ride_route: {
        Args: { p_ride_id: string }
        Returns: {
          eta: string
          kind: string
          leg: Database["public"]["Enums"]["ride_leg"]
          place_id: string
          place_text: string
          position: number
          request_id: string
        }[]
      }
      ride_route_json: { Args: { p_ride_id: string }; Returns: Json }
      ride_route_minutes: {
        Args: {
          p_leg?: Database["public"]["Enums"]["ride_leg"]
          p_ride_id: string
        }
        Returns: number
      }
      ride_routes_json: {
        Args: { p_ride_ids: string[] }
        Returns: {
          ride_id: string
          route: Json
        }[]
      }
      ride_rows_rebuild_all: { Args: never; Returns: number }
      ride_rows_rebuild_including_archived: { Args: never; Returns: number }
      ride_seats_verdict: {
        Args: { p_guests: Json; p_ride_id: string }
        Returns: string
      }
      ride_shorten_options: {
        Args: {
          p_car_id: string
          p_ends_at: string
          p_ride_id: string
          p_starts_at: string
        }
        Returns: Json
      }
      ride_shorten_options_for_request: {
        Args: { p_request_id: string }
        Returns: Json
      }
      ride_stop_options: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id?: string
          p_place_text?: string
          p_ride_id: string
          p_timing?: string
        }
        Returns: Json
      }
      ride_stop_remove_preview: {
        Args: {
          p_leg: Database["public"]["Enums"]["ride_leg"]
          p_place_id?: string
          p_place_text?: string
          p_ride_id: string
        }
        Returns: Json
      }
      ride_stretches: { Args: { p_ride_id: string }; Returns: Json }
      riders_losing_places: {
        Args: { p_removed: Json; p_ride_id: string }
        Returns: {
          name: string
          place: string
        }[]
      }
      rides_awaiting_answer: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          ride_id: string
        }[]
      }
      rides_stretches: { Args: { p_ride_ids: string[] }; Returns: Json }
      rides_with_people: {
        Args: {
          p_child_ids: string[]
          p_department_id?: string
          p_now?: string
          p_person_ids: string[]
        }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      route_hops_preview: {
        Args: { p_department_id: string; p_points: Json }
        Returns: Json
      }
      route_label: {
        Args: {
          p_department_id: string
          p_destination_id: string
          p_destination_text: string
          p_origin_id: string
          p_origin_text: string
          p_stops_text?: string
        }
        Returns: string
      }
      route_minutes_preview: {
        Args: { p_department_id: string; p_points: Json }
        Returns: number
      }
      sadran_cancel_ride: {
        Args: {
          p_close_request_ids?: string[]
          p_continue_request_ids?: string[]
          p_expected_version: number
          p_reason: string
          p_ride_id: string
        }
        Returns: Json
      }
      sadran_contact_of: {
        Args: { _department_id: string; _week_start: string }
        Returns: {
          full_name: string
          person_id: string
          phone: string
        }[]
      }
      sadranim_of: { Args: { _dept: string; _week: string }; Returns: string[] }
      save_car_guide: {
        Args: {
          p_car_id: string
          p_guide_id: string
          p_steps: Json
          p_title: string
          p_topic_id: string
        }
        Returns: string
      }
      save_request_template: {
        Args: { p_every_weeks?: number; p_request_id: string }
        Returns: string
      }
      save_reservation: {
        Args: {
          p_child_ids?: string[]
          p_companion_ids?: string[]
          p_id?: string
          p_payload: Json
        }
        Returns: string
      }
      send_all_board_changes: {
        Args: {
          p_days?: string[]
          p_department_id: string
          p_skip_keys?: string[]
          p_skip_proposals?: string[]
          p_week_start: string
        }
        Returns: Json
      }
      send_car_checklist_date_reminders: {
        Args: { p_now?: string }
        Returns: undefined
      }
      send_car_task_notices: { Args: { p_now?: string }; Returns: undefined }
      send_draft_proposals: {
        Args: {
          p_days?: string[]
          p_department_id: string
          p_week_start: string
        }
        Returns: Json
      }
      send_driver_reminders: { Args: { p_now?: string }; Returns: number }
      send_due_reminders: { Args: { p_now?: string }; Returns: number }
      send_proposal: {
        Args: {
          p_proposal_id: string
          p_replace_expected_version?: number
          p_replace_proposal_id?: string
          p_sent_via?: Database["public"]["Enums"]["notification_channel"][]
        }
        Returns: Json
      }
      send_test_notification: { Args: never; Returns: Json }
      set_ask_eval_case: {
        Args: { p_expect: Json; p_turn_id: string }
        Returns: undefined
      }
      set_car_kilometrage: {
        Args: { p_car_id: string; p_km: number; p_note?: string }
        Returns: string
      }
      set_car_use_scope: {
        Args: {
          p_car_id: string
          p_scope: Database["public"]["Enums"]["car_use_scope"]
        }
        Returns: undefined
      }
      set_freed_slot_opt_out: {
        Args: { p_opt_out: boolean; p_request_id: string }
        Returns: undefined
      }
      set_manual_boost: {
        Args: { p_reason: string; p_request_id: string; p_value: number }
        Returns: undefined
      }
      set_my_ask_hidden: { Args: { p_hidden: boolean }; Returns: undefined }
      set_my_default_origin: {
        Args: { p_department_id: string; p_origin_id: string }
        Returns: undefined
      }
      set_my_preferred_car: {
        Args: { p_car_id?: string; p_department_id: string }
        Returns: undefined
      }
      set_own_private_car: {
        Args: { p_car_id: string; p_owner_id?: string }
        Returns: undefined
      }
      set_policy_active: {
        Args: { p_is_active: boolean; p_policy_id: string }
        Returns: undefined
      }
      set_request_children: {
        Args: { p_child_ids: string[]; p_request_id: string }
        Returns: undefined
      }
      set_request_companions: {
        Args: { p_profile_ids: string[]; p_request_id: string }
        Returns: undefined
      }
      set_request_trip_type: {
        Args: {
          p_allow_car_away?: boolean
          p_expected_version: number
          p_keep_car?: boolean
          p_request_id: string
          p_trip_type: Database["public"]["Enums"]["trip_type"]
        }
        Returns: Json
      }
      set_ride_driver: {
        Args: {
          p_allow_busy?: boolean
          p_driver_id: string
          p_expected_version: number
          p_ride_id: string
        }
        Returns: Json
      }
      set_ride_driver_from_people: {
        Args: {
          p_allow_busy?: boolean
          p_expected_version: number
          p_person_key: string
          p_ride_id: string
          p_round_trip?: boolean
        }
        Returns: Json
      }
      set_ride_editors: {
        Args: { p_department_id: string; p_editor_ids: string[] }
        Returns: undefined
      }
      set_ride_passengers: {
        Args: {
          p_expected_version: number
          p_passengers: Json
          p_ride_id: string
        }
        Returns: undefined
      }
      set_ride_person_part: {
        Args: {
          p_expected_version: number
          p_key: string
          p_parts: Json
          p_ride_id: string
        }
        Returns: undefined
      }
      set_week_close_at: {
        Args: {
          p_close_at: string
          p_department_id: string
          p_week_start: string
        }
        Returns: undefined
      }
      set_week_phase: {
        Args: {
          p_department_id: string
          p_phase: Database["public"]["Enums"]["week_phase"]
          p_week_start: string
        }
        Returns: undefined
      }
      settle_waitlist_cluster: {
        Args: {
          _day: string
          _department_id: string
          _request_ids: string[]
          _week_start: string
        }
        Returns: number
      }
      settle_waitlist_group: {
        Args: { p_actor: string; p_group_id: string; p_request_ids: string[] }
        Returns: Json
      }
      shares_ride_with: { Args: { _profile: string }; Returns: boolean }
      shorten_series: {
        Args: { p_depart_at: string; p_request_id: string; p_return_at: string }
        Returns: string
      }
      siddur_waitlist: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          adults: number
          boosters: number
          child_names: string[]
          child_seats: number
          companion_names: string[]
          day: string
          depart_at: string
          destination_name: string
          ends_at: string
          guest_names: string[]
          is_mine: boolean
          missing_leg: string
          origin_is_home: boolean
          origin_name: string
          request_id: string
          requester_id: string
          requester_name: string
          return_at: string
          starts_at: string
          trip_type: Database["public"]["Enums"]["trip_type"]
          version: number
        }[]
      }
      snooze_request_template: {
        Args: { p_template_id: string; p_week_start: string }
        Returns: undefined
      }
      solver_state_fingerprint: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string
      }
      split_ride_companion: {
        Args: {
          p_expected_version: number
          p_profile_id: string
          p_request_id: string
          p_ride_id: string
        }
        Returns: string
      }
      split_series: {
        Args: {
          p_cut_after: number[]
          p_expected_version?: number
          p_request_id: string
        }
        Returns: Json
      }
      stop_request_template: {
        Args: { p_template_id: string }
        Returns: undefined
      }
      store_week_travel: {
        Args: { p_department_id: string; p_locations: Json; p_routes: Json }
        Returns: Json
      }
      submit_car_checklist: {
        Args: { p_answers: Json; p_car_id: string }
        Returns: Json
      }
      submit_request: { Args: { payload: Json }; Returns: Json }
      submit_series_request: { Args: { payload: Json }; Returns: Json }
      suggest_destination: {
        Args: { p_department_id: string; p_name: string; p_zone?: string }
        Returns: string
      }
      swap_day_cars: {
        Args: {
          p_allow_short_turnaround?: boolean
          p_allow_small_trunk?: boolean
          p_car_a: string
          p_car_b: string
          p_day: string
          p_department_id: string
          p_expected_fingerprint: string
          p_from?: string
          p_series_mode?: string
          p_skip_seats?: boolean
          p_until?: string
          p_week_start: string
        }
        Returns: Json
      }
      switch_request_plan: {
        Args: { p_expected_version: number; p_request_id: string; p_to: string }
        Returns: Json
      }
      sync_request_coverage: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      take_over_ride_driver: {
        Args: {
          p_allow_busy?: boolean
          p_expected_version: number
          p_ride_id: string
        }
        Returns: undefined
      }
      try_auto_approve: { Args: { p_request_id: string }; Returns: Json }
      try_auto_approve_series: { Args: { p_series_id: string }; Returns: Json }
      try_widen_one_way_leg: {
        Args: {
          p_car: string
          p_dept: string
          p_direction: string
          p_home: string
          p_ride_id: string
          p_turnaround: string
          p_week: string
        }
        Returns: string
      }
      typical_usage: { Args: { p_department_id: string }; Returns: Json }
      unassign_ride: {
        Args: { p_expected_version: number; p_ride_id: string }
        Returns: undefined
      }
      undo_board_change: {
        Args: {
          p_department_id: string
          p_txids: number[]
          p_week_start: string
        }
        Returns: number
      }
      unmerge_request: {
        Args: {
          p_expected_version: number
          p_request_id: string
          p_ride_id: string
        }
        Returns: undefined
      }
      unpublish_days: {
        Args: {
          p_days: string[]
          p_department_id: string
          p_dry_run?: boolean
          p_expected_fingerprint: string
          p_week_start: string
        }
        Returns: Json
      }
      update_car_issue: {
        Args: { p_action: string; p_description?: string; p_issue_id: string }
        Returns: undefined
      }
      update_car_maintenance: {
        Args: { p_block_id: string; p_ends_at: string; p_starts_at: string }
        Returns: Json
      }
      update_ride_public_notes: {
        Args: { p_expected_version: number; p_notes: string; p_ride_id: string }
        Returns: undefined
      }
      upsert_car_checklist_item: {
        Args: {
          p_active?: boolean
          p_department_id: string
          p_item_id: string
          p_kind: Database["public"]["Enums"]["car_checklist_item_kind"]
          p_label: string
          p_remind_days_before: number
          p_required: boolean
        }
        Returns: string
      }
      upsert_car_guide_topic: {
        Args: {
          p_active?: boolean
          p_department_id: string
          p_required: boolean
          p_title: string
          p_topic_id: string
        }
        Returns: string
      }
      validate_policy_rules: { Args: { _rules: Json }; Returns: boolean }
      validate_proposal_payload: {
        Args: {
          _payload: Json
          _type: Database["public"]["Enums"]["proposal_type"]
        }
        Returns: boolean
      }
      waitlist_cause: {
        Args: { r: Database["public"]["Tables"]["requests"]["Row"] }
        Returns: string
      }
      waitlist_group_holding: {
        Args: {
          p_car_id: string
          p_from: string
          p_request_id: string
          p_until: string
        }
        Returns: string
      }
      waitlist_group_holds: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          car_id: string
          gap_from: string
          gap_until: string
          group_id: string
          held_from: string
          held_until: string
        }[]
      }
      waitlist_group_leave: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      waitlist_group_offer: { Args: { p_request_id: string }; Returns: string }
      week_board_rides: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      week_board_rides_managed: {
        Args: {
          p_department_id: string
          p_ride_ids: string[]
          p_week_start: string
        }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      week_board_rides_rows: {
        Args: {
          p_department_id: string
          p_ride_ids: string[]
          p_week_start: string
        }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      week_board_rides_subset: {
        Args: {
          p_department_id: string
          p_ride_ids: string[]
          p_week_start: string
        }
        Returns: {
          auto_relocation: boolean | null
          blocked_until: string | null
          car_id: string | null
          department_id: string | null
          destination_id: string | null
          destination_name: string | null
          driver_id: string | null
          driver_name: string | null
          ends_at: string | null
          id: string | null
          is_chauffeur: boolean | null
          is_pinned: boolean | null
          needs_driver: boolean | null
          notes: string | null
          origin_id: string | null
          origin_name: string | null
          overflow_allowed: boolean | null
          overnight_ack_by: string | null
          passengers: Json | null
          people: Json | null
          pin_reason: string | null
          planning_conflict: boolean | null
          relay_partner: Json | null
          route: Json | null
          series_count: number | null
          series_id: string | null
          series_index: number | null
          served: Json | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ride_status"] | null
          turnaround_override_minutes: number | null
          version: number | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "v_board_rides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      week_change_seqs: {
        Args: { p_department_id: string; p_weeks: string[] }
        Returns: {
          dept_seq: number
          public_seq: number
          seq: number
          week_start: string
        }[]
      }
      week_parts: {
        Args: {
          p_department_id: string
          p_parts: string[]
          p_week_start: string
        }
        Returns: Json
      }
      week_phase_timestamps: {
        Args: {
          p_settings: Database["public"]["Tables"]["department_settings"]["Row"]
          p_week_start: string
        }
        Returns: {
          close_at: string
          open_at: string
          publish_at: string
        }[]
      }
      week_range: { Args: { _week_start: string }; Returns: unknown }
      week_range_label: { Args: { _week_start: string }; Returns: string }
      week_state_fingerprint: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: string
      }
      week_travel_todo: {
        Args: {
          p_department_id: string
          p_limit?: number
          p_week_start: string
        }
        Returns: Json
      }
      weekday_short_label: { Args: { d: string }; Returns: string }
      withdraw_all_requests: {
        Args: { p_department_id: string; p_week_start: string }
        Returns: number
      }
      withdraw_car_task: { Args: { p_task_id: string }; Returns: undefined }
      withdraw_duplicate_request: {
        Args: { p_expected_version: number; p_request_id: string }
        Returns: Json
      }
      withdraw_freed_slot_claim: {
        Args: { p_offer_id: string; p_request_id: string }
        Returns: undefined
      }
      withdraw_proposal: { Args: { p_proposal_id: string }; Returns: undefined }
      withdraw_request: {
        Args: { p_expected_version: number; p_request_id: string }
        Returns: undefined
      }
    }
    Enums: {
      answer_channel: "token" | "session" | "sadran"
      approval_status: "pending" | "approved" | "blocked"
      audit_action: "insert" | "update" | "delete"
      car_care_kind: "tire_fill" | "wash" | "urea_fill"
      car_checklist_item_kind: "yes_no" | "number" | "date"
      car_fuel_type: "gasoline" | "diesel" | "electric"
      car_issue_category:
        | "warning_light"
        | "mechanical"
        | "lighting"
        | "physical_damage"
        | "urea"
      car_issue_status: "open" | "resolved"
      car_odometer_kind: "reading" | "correction"
      car_status: "active" | "maintenance" | "retired"
      car_task_kind: "tire_fill" | "wash" | "kilometrage" | "other"
      car_task_status: "open" | "done" | "withdrawn"
      car_type: "shared" | "temporary"
      car_use_scope:
        | "owners"
        | "co_parents"
        | "editors"
        | "sadranim"
        | "everyone"
      freed_claim_status:
        | "offered"
        | "claimed"
        | "approved"
        | "declined"
        | "withdrawn"
      freed_offer_status:
        | "open"
        | "auto_assigned"
        | "pending_approval"
        | "approved"
        | "expired"
        | "closed"
      home_week_preference: "auto" | "live" | "open"
      leg_car_mode: "keep" | "relay" | "passenger" | "chauffeur"
      notification_channel: "push" | "inbox" | "whatsapp" | "email"
      notification_event:
        | "window_open"
        | "window_closing"
        | "window_closed_solve_now"
        | "publish_reminder"
        | "published"
        | "outcome_changed"
        | "proposal_received"
        | "proposal_answered"
        | "freed_slot"
        | "freed_slot_auto"
        | "claim_approved"
        | "claim_declined"
        | "claim_contested"
        | "maintenance_affects"
        | "late_request"
        | "waitlisted_request"
        | "auto_approved"
        | "request_changed"
        | "access_request"
        | "access_approved"
        | "status_changed"
        | "car_care"
        | "waitlist_contested"
        | "waitlist_resolved"
        | "window_changed"
        | "car_swapped"
        | "test_notification"
        | "companion_added"
        | "changelog"
        | "car_task"
        | "ride_edited"
        | "driver_reminder"
        | "ride_editor_added"
        | "private_car_changed"
      party_response: "pending" | "accepted" | "declined"
      proposal_status:
        | "draft"
        | "sent"
        | "accepted"
        | "declined"
        | "expired"
        | "applied"
        | "withdrawn"
      proposal_type:
        | "shift"
        | "merge"
        | "deny"
        | "external"
        | "origin"
        | "alternative"
      push_outbox_status: "pending" | "sent" | "failed" | "dead"
      request_fallback: "none" | "alternative" | "manage"
      request_status:
        | "draft"
        | "submitted"
        | "proposed"
        | "assigned"
        | "merged"
        | "waitlisted"
        | "denied"
        | "external"
        | "withdrawn"
        | "cancelled"
      ride_leg: "out" | "return" | "both"
      ride_role: "driver" | "passenger"
      ride_status: "draft" | "confirmed" | "flagged" | "cancelled"
      ride_type_color:
        | "blue"
        | "pink"
        | "teal"
        | "orange"
        | "gray"
        | "green"
        | "yellow"
        | "red"
      role: "member" | "sadran" | "admin"
      solver_run_status: "succeeded" | "failed"
      template_schedule: "weekly" | "dated"
      time_anchor: "leave" | "arrive"
      tire_state: "ok" | "low" | "very_low" | "unchecked"
      trip_shape: "round_trip" | "one_way_to" | "one_way_from"
      trip_type: "round_trip" | "one_way" | "drop_off"
      waitlist_group_status: "open" | "resolved" | "cancelled"
      week_phase:
        | "upcoming"
        | "open"
        | "solving"
        | "published"
        | "live"
        | "archived"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      answer_channel: ["token", "session", "sadran"],
      approval_status: ["pending", "approved", "blocked"],
      audit_action: ["insert", "update", "delete"],
      car_care_kind: ["tire_fill", "wash", "urea_fill"],
      car_checklist_item_kind: ["yes_no", "number", "date"],
      car_fuel_type: ["gasoline", "diesel", "electric"],
      car_issue_category: [
        "warning_light",
        "mechanical",
        "lighting",
        "physical_damage",
        "urea",
      ],
      car_issue_status: ["open", "resolved"],
      car_odometer_kind: ["reading", "correction"],
      car_status: ["active", "maintenance", "retired"],
      car_task_kind: ["tire_fill", "wash", "kilometrage", "other"],
      car_task_status: ["open", "done", "withdrawn"],
      car_type: ["shared", "temporary"],
      car_use_scope: [
        "owners",
        "co_parents",
        "editors",
        "sadranim",
        "everyone",
      ],
      freed_claim_status: [
        "offered",
        "claimed",
        "approved",
        "declined",
        "withdrawn",
      ],
      freed_offer_status: [
        "open",
        "auto_assigned",
        "pending_approval",
        "approved",
        "expired",
        "closed",
      ],
      home_week_preference: ["auto", "live", "open"],
      leg_car_mode: ["keep", "relay", "passenger", "chauffeur"],
      notification_channel: ["push", "inbox", "whatsapp", "email"],
      notification_event: [
        "window_open",
        "window_closing",
        "window_closed_solve_now",
        "publish_reminder",
        "published",
        "outcome_changed",
        "proposal_received",
        "proposal_answered",
        "freed_slot",
        "freed_slot_auto",
        "claim_approved",
        "claim_declined",
        "claim_contested",
        "maintenance_affects",
        "late_request",
        "waitlisted_request",
        "auto_approved",
        "request_changed",
        "access_request",
        "access_approved",
        "status_changed",
        "car_care",
        "waitlist_contested",
        "waitlist_resolved",
        "window_changed",
        "car_swapped",
        "test_notification",
        "companion_added",
        "changelog",
        "car_task",
        "ride_edited",
        "driver_reminder",
        "ride_editor_added",
        "private_car_changed",
      ],
      party_response: ["pending", "accepted", "declined"],
      proposal_status: [
        "draft",
        "sent",
        "accepted",
        "declined",
        "expired",
        "applied",
        "withdrawn",
      ],
      proposal_type: [
        "shift",
        "merge",
        "deny",
        "external",
        "origin",
        "alternative",
      ],
      push_outbox_status: ["pending", "sent", "failed", "dead"],
      request_fallback: ["none", "alternative", "manage"],
      request_status: [
        "draft",
        "submitted",
        "proposed",
        "assigned",
        "merged",
        "waitlisted",
        "denied",
        "external",
        "withdrawn",
        "cancelled",
      ],
      ride_leg: ["out", "return", "both"],
      ride_role: ["driver", "passenger"],
      ride_status: ["draft", "confirmed", "flagged", "cancelled"],
      ride_type_color: [
        "blue",
        "pink",
        "teal",
        "orange",
        "gray",
        "green",
        "yellow",
        "red",
      ],
      role: ["member", "sadran", "admin"],
      solver_run_status: ["succeeded", "failed"],
      template_schedule: ["weekly", "dated"],
      time_anchor: ["leave", "arrive"],
      tire_state: ["ok", "low", "very_low", "unchecked"],
      trip_shape: ["round_trip", "one_way_to", "one_way_from"],
      trip_type: ["round_trip", "one_way", "drop_off"],
      waitlist_group_status: ["open", "resolved", "cancelled"],
      week_phase: [
        "upcoming",
        "open",
        "solving",
        "published",
        "live",
        "archived",
      ],
    },
  },
} as const

